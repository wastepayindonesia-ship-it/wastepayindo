import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { generateKodePelanggan } from "@/lib/kode-pelanggan";
import { generateNoInvoice } from "@/lib/invoice";
import { hitungJatuhTempoKonsumen } from "@/lib/tagihan";
import { tetapkanJadwalDanPetugasPelanggan } from "@/lib/penugasan-jadwal";
import { checkSchemaReadiness } from "@/lib/db-patch";
import { requireTenantContext } from "@/lib/tenant";
import { customerAdministrativeFields } from "@/lib/server/customer-projection";
import {
  HouseAssignmentError,
  parseHouseIdInput,
  syncCustomerOccupancy,
  validateHouseForTenant,
  type ValidatedHouseTarget,
} from "@/lib/server/house-assignment";
import { withTenantRequest } from "@/lib/tenant/authorized-request";
import { persistBase64Image } from "@/lib/server/media-storage";
import { resolvePelangganAttribution } from "@/lib/commission";
import { activeDriverTaskWhere } from '@/lib/server/driver-assignment';

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const search = searchParams.get("search") || "";
  const wilayahId = searchParams.get("wilayahId");
  const kelurahanIdParam = searchParams.get("kelurahanId");
  const status = searchParams.get("status");
  const kategori = searchParams.get("kategori");
  const skemaBayarParam = searchParams.get("skemaBayar");
  const indukKolektifIdParam = searchParams.get("indukKolektifId");

  const auth = await withTenantRequest(request, "petugas", async (tx, context) => {
  // Privacy scope: petugas lapangan hanya melihat pelanggan di KELURAHAN-nya
  // sendiri (data pribadi pelanggan kelurahan lain tidak boleh terbuka).
  // Parameter ?wilayahId dari petugas diabaikan (tidak bisa lintas kelurahan).
  // Parameter tenant dari klien tidak pernah menjadi bukti akses. Untuk
  // platform core hanya superadmin dengan target eksplisit yang boleh membaca.
  if (context.isCore && context.role !== "superadmin") {
    return { kind: "forbidden" as const };
  }

  const session = context.user;
  if (context.estateScope === "deny" || (context.estateScope === "single_estate" && !context.estateId)) {
    return { kind: "missing_scope" as const };
  }
  const estateWhere: Prisma.PelangganWhereInput = context.estateScope === "single_estate"
    ? { house: { is: { tenantId: context.tenantId, estateId: context.estateId! } } }
    : {};
  const where: Prisma.PelangganWhereInput = { deletedAt: null, tenantId: context.tenantId, ...estateWhere };

  // A field worker is not entitled to the administrative customer record.
  // Assignment is proven by an active, tenant-owned route and schedule linked
  // to the authenticated user's active Petugas record, not client parameters.
  if (context.role === "petugas") {
    const assignment = activeDriverTaskWhere(context);
    if (!assignment) return { kind: 'missing_scope' as const };
    const pickups = await tx.pelanggan.findMany({
      where: {
        ...where,
        pengangkutan: { some: assignment },
        ...(search ? { OR: [
          { kodePelanggan: { contains: search, mode: "insensitive" } },
          { alamat: { contains: search, mode: "insensitive" } },
        ] } : {}),
      },
      select: {
        kodePelanggan: true,
        alamat: true,
        latitude: true,
        longitude: true,
        pengangkutan: {
          where: assignment,
          orderBy: { tanggal: "desc" },
          take: 1,
          select: { status: true },
        },
      },
      orderBy: { kodePelanggan: "asc" },
      take: 100,
    });
    return { kind: "pickup" as const, data: pickups.map(({ pengangkutan, ...pickup }) => ({
      ...pickup, statusPengangkutan: pengangkutan[0]?.status ?? null,
    })) };
  }

  if (kelurahanIdParam) {
    where.kelurahanId = parseInt(kelurahanIdParam);
  } else if (wilayahId) {
    where.wilayahId = parseInt(wilayahId);
  }

  const referalParam = searchParams.get("referal");
  if (referalParam) {
    where.referal = { contains: referalParam.trim(), mode: "insensitive" };
  }

  if (search) {
    where.OR = [
      { nama: { contains: search, mode: "insensitive" } },
      { alamat: { contains: search, mode: "insensitive" } },
      { noTelepon: { contains: search, mode: "insensitive" } },
      { kodePelanggan: { contains: search, mode: "insensitive" } },
      { referal: { contains: search, mode: "insensitive" } },
    ];
  }
  if (status) {
    where.status = status;
  }
  const kondisiAkunParam = searchParams.get("kondisiAkun");
  if (kondisiAkunParam) {
    (where as Record<string, unknown>).kondisiAkun = kondisiAkunParam;
  }
  if (kategori) {
    where.kategori = kategori;
  }
  if (skemaBayarParam) {
    where.skemaBayar = skemaBayarParam;
  }
  if (indukKolektifIdParam) {
    where.indukKolektifId = parseInt(indukKolektifIdParam);
  }
  const zonaIdParam = searchParams.get("zonaId");
  if (zonaIdParam) {
    where.wilayah = { zonaId: parseInt(zonaIdParam) };
  }

  // Fast-path untuk pemanggilan dropdown Induk Kolektif agar instan & tidak trigger full table scan / multi-count
  if (skemaBayarParam === "kolektif_induk" && !search && !searchParams.get("full")) {
    const indukList = await tx.pelanggan.findMany({
      where: {
        ...(where.tenantId ? { tenantId: where.tenantId } : {}),
        ...estateWhere,
        skemaBayar: "kolektif_induk",
        deletedAt: null,
        ...(status ? { status } : {}),
      },
      select: {
        id: true,
        nama: true,
        noTelepon: true,
        kodePelanggan: true,
        namaGrupKolektif: true,
        alamat: true,
        status: true,
        _count: {
          select: {
            anggotaKolektif: { where: { deletedAt: null, tenantId: context.tenantId, ...estateWhere } },
          },
        },
      },
      orderBy: { nama: "asc" },
    });
    return { kind: "induk" as const, data: indukList };
  }

  // Parameter paginasi opsional (backward compatible)
  const pageParam = searchParams.get("page");
  const limitParam = searchParams.get("limit");
  const isPaginated = Boolean(pageParam || limitParam);

  let skip: number | undefined;
  let take: number | undefined;
  let page = 1;
  let limit = 50;

  if (isPaginated) {
    page = Math.max(1, parseInt(pageParam || "1") || 1);
    limit = Math.min(1000, Math.max(1, parseInt(limitParam || "50") || 50));
    skip = (page - 1) * limit;
    take = limit;
  }

  // Scope where untuk perhitungan status badge (menghormati scope tenant dan kelurahan jika ada)
  const countWhere: Prisma.PelangganWhereInput = { deletedAt: null, ...estateWhere };
  if (where.tenantId) {
    countWhere.tenantId = where.tenantId;
  }
  if (where.kelurahanId) {
    countWhere.kelurahanId = where.kelurahanId;
  }

  const [pelanggan, total, statusGroups] = await Promise.all([
    tx.pelanggan.findMany({
      where,
      skip,
      take,
      select: {
        ...customerAdministrativeFields,
        sumberAkuisisi: context.role !== "kasir",
        komisiRate: context.role !== "kasir",
        wilayah: {
          select: {
            id: true, nama: true, kode: true, rt: true, rw: true, kelurahan: true,
            kecamatan: true, kota: true, kelurahanId: true, zonaId: true,
            zona: { select: { id: true, nama: true, warna: true } },
          },
        },
        kelurahan: { select: { id: true, nama: true, kode: true, kecamatan: true, kota: true } },
        paket: { select: { id: true, kode: true, nama: true, harga: true, deskripsi: true } },
        house: { select: { id: true, estateId: true, kode: true } },
        // Parent may belong to another estate in legacy data: omit it for
        // restricted users rather than disclose PII without ownership proof.
        indukKolektif: context.estateScope === "single_estate" ? false : {
          select: {
            id: true,
            nama: true,
            noTelepon: true,
            kodePelanggan: true,
            namaGrupKolektif: true,
          },
        },
        _count: {
          select: {
            anggotaKolektif: { where: { tenantId: context.tenantId, ...estateWhere } },
            tagihan: true,
            // Legacy payment->invoice links may cross estates; do not expose
            // that count to an estate-scoped role without ownership proof.
            pembayaran: context.estateScope === "single_estate" ? false : { where: { tenantId: context.tenantId } },
          },
        },
        jadwal: context.estateScope === "single_estate" ? false : {
          where: { aktif: true, tenantId: context.tenantId, rute: { is: { tenantId: context.tenantId } } },
          select: { id: true, hari: true, jam: true, aktif: true,
            rute: { select: { id: true, nama: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    isPaginated ? tx.pelanggan.count({ where }) : Promise.resolve(0),
    tx.pelanggan.groupBy({
      by: ["status"],
      where: countWhere,
      _count: { id: true },
    }),
  ]);

  const countsMap: Record<string, number> = {
    aktif: 0,
    calon: 0,
    nonaktif: 0,
    libur: 0,
    total: 0,
  };
  for (const g of statusGroups) {
    if (g.status && g.status in countsMap) {
      countsMap[g.status] = g._count.id;
    }
    countsMap.total += g._count.id;
  }

  // Optimasi payload: fotoRumah yang berupa base64 besar dikonversi jadi URL endpoint /api/pelanggan/[id]/foto
  // agar response JSON tidak membengkak ratusan megabyte dan tidak membuat browser tab crash/timeout.
  const mappedPelanggan = pelanggan.map((p) => ({
    ...p,
    ...(context.estateScope === "single_estate" ? { jadwal: [] } : {}),
    // Never expose public legacy URLs or internal private object references.
    fotoRumah: p.fotoRumah?.trim() ? `/api/pelanggan/${p.id}/foto` : null,
  }));

  const responseHeaders = {
    "X-Total-Count": String(isPaginated ? total : pelanggan.length),
    "X-Count-Total": String(countsMap.total),
    "X-Count-Aktif": String(countsMap.aktif),
    "X-Count-Calon": String(countsMap.calon),
    "X-Count-Nonaktif": String(countsMap.nonaktif),
    "X-Count-Libur": String(countsMap.libur),
    "Cache-Control": "no-store, no-cache, must-revalidate",
  };

  if (isPaginated) {
    return { kind: "paginated" as const, data: mappedPelanggan, total, page, limit, headers: responseHeaders };
  }
  return { kind: "list" as const, data: mappedPelanggan, headers: responseHeaders };
  });
  if (!auth.ok) return auth.response;
  if (auth.data.kind === "forbidden") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (auth.data.kind === "missing_scope") {
    return NextResponse.json({ error: "Akun belum ter-link ke kelurahan petugas" }, { status: 403 });
  }
  if (auth.data.kind === "pickup") return NextResponse.json(auth.data.data, { headers: { "Cache-Control": "private, no-store" } });
  if (auth.data.kind === "induk") return NextResponse.json(auth.data.data, { headers: { "Cache-Control": "private, no-store" } });
  if (auth.data.kind === "paginated") {
    return NextResponse.json({ data: auth.data.data, total: auth.data.total, page: auth.data.page, limit: auth.data.limit, totalPages: Math.ceil(auth.data.total / auth.data.limit) }, { headers: auth.data.headers });
  }
  return NextResponse.json(auth.data.data, { headers: auth.data.headers });
}

export async function POST(request: Request) {
  const access = await requireTenantContext(request, 'admin');
  if (!access.success) return access.response;
  if (access.context.isCore || access.context.role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  const effectiveTenantId = access.context.tenantId;

  try {
    const body = await request.json();
    const {
      nama,
      noTelepon,
      kategori,
      alamat,
      rtRw,
      fotoRumah,
      patokanLokasi,
      latitude,
      longitude,
      koordinatSumber,
      koordinatAkurasi,
      penanggungjawab,
      referal,
      customTarif,
      kelurahanId,
      paketId,
      status,
      catatan,
      zonaId,
      wilayahId,
      skemaBayar,
      indukKolektifId,
      namaGrupKolektif,
      houseId: rawHouseId,
    } = body;

    if (!nama || !noTelepon || !alamat || !kelurahanId) {
      return NextResponse.json(
        { error: "Nama, no telepon, alamat, dan kelurahan harus diisi" },
        { status: 400 }
      );
    }

    if (body.tenantId !== undefined && body.tenantId !== effectiveTenantId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const parsedHouseId = parseHouseIdInput(rawHouseId);

    // Resolusi wilayah & zona area pickup (terisolasi per tenant)
    let finalWilayahId = wilayahId ? parseInt(wilayahId) : null;
    if (zonaId && !finalWilayahId && kelurahanId) {
      const zid = parseInt(zonaId);
      const kid = parseInt(kelurahanId);
      let w = await prisma.wilayah.findFirst({
        where: { kelurahanId: kid, zonaId: zid, tenantId: effectiveTenantId },
      });
      if (!w) {
        const zona = await prisma.zona.findFirst({
          where: { id: zid },
          select: { nama: true },
        });
        w = await prisma.wilayah.create({
          data: {
            nama: rtRw ? `RT/RW ${rtRw}` : (zona?.nama || `Zona ${zid}`),
            kelurahanId: kid,
            zonaId: zid,
            tenantId: effectiveTenantId,
          },
        });
      }
      finalWilayahId = w.id;
    }

    // Simpan foto rumah ke file storage jika berupa Base64 terisolasi per tenant
    const savedFotoRumah = await persistBase64Image(fotoRumah, "pelanggan", effectiveTenantId);

    // Kode pelanggan kini menggunakan nomor WhatsApp (noTelepon) atau kustom jika disediakan
    const kodePelanggan = body.kodePelanggan ? String(body.kodePelanggan).trim() : noTelepon;

    const attribution = await resolvePelangganAttribution({
      requestedSource: 'MITRA',
      noTelepon: String(noTelepon),
      tenantId: effectiveTenantId,
    });

    const runAtomic = async <T>(work: (dbTx: typeof prisma) => Promise<T>): Promise<T> =>
      typeof prisma.$transaction === "function"
        ? prisma.$transaction((tx) => work(tx as unknown as typeof prisma))
        : work(prisma);

    let pelanggan;
    try {
      pelanggan = await runAtomic(async (tx) => {
        let validatedHouse: ValidatedHouseTarget | null = null;
        if (typeof parsedHouseId === "number") {
          validatedHouse = await validateHouseForTenant(tx, {
            tenantId: effectiveTenantId,
            houseId: parsedHouseId,
          });
        }

        const created = await tx.pelanggan.create({
          data: {
            tenantId: effectiveTenantId,
            nama,
            noTelepon,
            kodePelanggan,
            sumberAkuisisi: attribution.sumberAkuisisi,
            komisiRate: attribution.komisiRate,
            kategori: kategori || "level_1",
            alamat,
            rtRw,
            fotoRumah: savedFotoRumah || null,
            patokanLokasi,
            latitude: latitude ? parseFloat(latitude) : null,
            longitude: longitude ? parseFloat(longitude) : null,
            koordinatSumber: koordinatSumber || null,
            koordinatAkurasi: koordinatAkurasi ? parseFloat(koordinatAkurasi) : null,
            penanggungjawab,
            referal,
            customTarif: customTarif ? parseFloat(customTarif) : null,
            kelurahanId: parseInt(kelurahanId),
            wilayahId: finalWilayahId,
            houseId: validatedHouse?.id ?? null,
            paketId: paketId ? parseInt(paketId) : null,
            status: status || "aktif",
            catatan: catatan || null,
            skemaBayar: skemaBayar || "mandiri",
            indukKolektifId: indukKolektifId ? parseInt(indukKolektifId) : null,
            namaGrupKolektif: namaGrupKolektif || null,
          },
          include: {
            kelurahan: true,
            paket: true,
            indukKolektif: true,
            wilayah: {
              include: { zona: true },
            },
          },
        });

        if (validatedHouse) {
          await syncCustomerOccupancy(tx, {
            tenantId: effectiveTenantId,
            customerId: created.id,
            nextHouseId: validatedHouse.id,
            estateId: validatedHouse.estateId,
          });
        }

        return created;
      });
    } catch (e) {
      if (e instanceof HouseAssignmentError) {
        throw e;
      }
      if (e instanceof Prisma.PrismaClientKnownRequestError && (e as any).code === "P2002") {
        return NextResponse.json(
          { error: "Nomor WhatsApp ini sudah terdaftar. Silakan gunakan nomor lain." },
          { status: 400 }
        );
      }
      throw e;
    }

    // Penugasan Mobil Armada Pickup, Rute, dan Jadwal Pengangkutan (bisa multi-hari)
    if (body.ruteId || body.kendaraanId || body.petugasId || body.hari || body.jadwalHari) {
      await tetapkanJadwalDanPetugasPelanggan({
        pelangganId: pelanggan.id,
        kelurahanId: pelanggan.kelurahanId,
        zonaId: zonaId ? parseInt(zonaId) : null,
        kendaraanId: body.kendaraanId ? parseInt(body.kendaraanId) : null,
        petugasId: body.petugasId ? parseInt(body.petugasId) : null,
        ruteId: body.ruteId ? parseInt(body.ruteId) : null,
        hari: body.hari || body.jadwalHari,
        jam: body.jam,
      });
    }

    // Auto-generate tagihan bulan ini — hanya untuk pelanggan aktif
    // (calon/nonaktif/libur tidak ikut ditagih)
    try {
      if (pelanggan.status !== "aktif") {
        // lewati
      } else {
        const now = new Date();
        const bulan = now.getMonth() + 1;
        const tahun = now.getFullYear();

        // Cek apakah tagihan sudah ada
        const existing = await prisma.tagihan.findUnique({
          where: { pelangganId_bulan_tahun: { pelangganId: pelanggan.id, bulan, tahun } },
        });

        if (!existing) {
          // Hitung tarif: customTarif > paket.harga > kategori tarif default
          let tarif = pelanggan.customTarif;
          if (!tarif && pelanggan.paket) {
            tarif = pelanggan.paket.harga;
          }
          if (!tarif) {
            const kategoriTarif = await prisma.kategoriTarif.findUnique({
              where: { kategori: pelanggan.kategori },
            });
            tarif = kategoriTarif?.tarif ?? 0;
          }

          await prisma.tagihan.create({
            data: {
              pelangganId: pelanggan.id,
              bulan,
              tahun,
              jumlah: tarif,
              status: "belum_bayar",
              jatuhTempo: hitungJatuhTempoKonsumen(pelanggan.createdAt, bulan, tahun),
              keterangan: `Tagihan perdana (Siklus tgl ${new Date(pelanggan.createdAt).getDate()})`,
              noInvoice: generateNoInvoice(pelanggan.kodePelanggan, bulan, tahun),
            },
          });
        }
      }
    } catch {
      // Gagal generate tagihan otomatis bukan error fatal
    }

    await logAudit("create", "Pelanggan", pelanggan.id, undefined, {
      nama: pelanggan.nama,
      kodePelanggan: pelanggan.kodePelanggan,
      kelurahanId: pelanggan.kelurahanId,
      houseId: pelanggan.houseId ?? null,
    });

    return NextResponse.json(pelanggan, { status: 201 });
  } catch (err: any) {
    if (err instanceof HouseAssignmentError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    if (err?.code === "P2002" || (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) {
      return NextResponse.json(
        { error: "Nomor WhatsApp atau Kode Pelanggan ini sudah terdaftar pada pelanggan lain." },
        { status: 400 }
      );
    }
    return NextResponse.json(
      { error: "Gagal menambah pelanggan" },
      { status: 500 }
    );
  }
}
