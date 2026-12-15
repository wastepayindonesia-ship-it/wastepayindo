import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { getPetugasKelurahan } from "@/lib/scope";
import { activeDriverTaskWhere } from '@/lib/server/driver-assignment';
import { generateNoInvoice } from "@/lib/invoice";
import { hitungJatuhTempoKonsumen } from "@/lib/tagihan";
import { tetapkanJadwalDanPetugasPelanggan } from "@/lib/penugasan-jadwal";
import { kirimNotifikasi, templatePendaftaranDisetujui } from "@/lib/wa";
import { persistBase64Image } from "@/lib/server/media-storage";
import { resolveTenantWithDbFallback, resolveTenantByIdWithDbFallback, matchesTenantScope, requireTenantContext } from "@/lib/tenant";
import { withTenantRequest } from "@/lib/tenant/authorized-request";
import { customerAdministrativeFields } from "@/lib/server/customer-projection";
import {
  HouseAssignmentError,
  parseHouseIdInput,
  syncCustomerOccupancy,
  validateHouseForTenant,
  type ValidatedHouseTarget,
} from "@/lib/server/house-assignment";

type TenantAccessResult =
  | { error: NextResponse; effectiveTenantId?: never }
  | { error: null; effectiveTenantId: string };

async function checkPelangganTenantAccess(
  request: Request,
  session: { role: string; tenantId?: string | null },
  recordTenantId: string | null | undefined
): Promise<TenantAccessResult> {
  const rawHost = request.headers.get("x-forwarded-host") || request.headers.get("host") || "";
  const tenantCtx = await resolveTenantWithDbFallback(rawHost);

  if (session.role === "superadmin") {
    // SEC-07: tidak ada lagi fallback `tenant-pilot-upsheru`. Superadmin yang
    // mengakses data pelanggan harus memiliki tenant yang dapat ditentukan dari
    // baris itu sendiri, dari sesi, atau dari host yang sah. Bila ketiganya
    // kosong, akses DITOLAK (fail-closed) alih-alih diam-diam masuk ke tenant pilot.
    const resolvedId =
      recordTenantId ||
      (session.tenantId && session.tenantId !== "tenant-core-o2w" ? session.tenantId : null) ||
      (!tenantCtx.isCore && tenantCtx.tenant.id !== "tenant-unresolved" ? tenantCtx.tenant.id : null);
    if (!resolvedId) {
      return {
        error: NextResponse.json(
          {
            error:
              "Forbidden: Superadmin harus menentukan tenant target secara eksplisit (pilih mitra aktif) sebelum mengakses data pelanggan.",
          },
          { status: 403 }
        ),
      };
    }
    return { error: null, effectiveTenantId: resolvedId };
  }

  let effectiveTenantId = tenantCtx.tenant.id;
  let effectiveIsPilot = tenantCtx.isPilot;
  if (tenantCtx.isCore) {
    if (!session.tenantId || session.tenantId === "tenant-core-o2w") {
      return {
        error: NextResponse.json({ error: "Forbidden: Akun mitra belum terikat ke tenant aktif" }, { status: 403 }),
      };
    }
    const mitraCfg = await resolveTenantByIdWithDbFallback(session.tenantId);
    effectiveTenantId = session.tenantId;
    effectiveIsPilot = mitraCfg?.slug === "upsheru";
  }
  if (!matchesTenantScope(recordTenantId, { tenantId: effectiveTenantId, isPilot: effectiveIsPilot })) {
    return {
      error: NextResponse.json({ error: "Forbidden: Pelanggan bukan milik organisasi tenant Anda" }, { status: 403 }),
    };
  }
  return { error: null, effectiveTenantId: recordTenantId || effectiveTenantId };
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) {
    return NextResponse.json({ error: "ID pelanggan tidak valid" }, { status: 400 });
  }
  try {
    const result = await withTenantRequest(request, "petugas", async (tx, context) => {
      if (context.estateScope === "deny" || (context.estateScope === "single_estate" && !context.estateId)) return null;
      const estate = context.estateScope === "single_estate"
        ? { house: { is: { tenantId: context.tenantId, estateId: context.estateId! } } }
        : {};
      if (context.role === "petugas") {
        const assignment = activeDriverTaskWhere(context);
        if (!assignment) return null;
        const pickup = await tx.pelanggan.findFirst({
          where: {
            id, tenantId: context.tenantId, deletedAt: null, ...estate,
            pengangkutan: { some: assignment },
          },
          select: { kodePelanggan: true, alamat: true, latitude: true, longitude: true,
            pengangkutan: { where: assignment, orderBy: { tanggal: "desc" }, take: 1, select: { status: true } },
          },
        });
        if (!pickup) return null;
        const { pengangkutan, ...data } = pickup;
        return { kind: "pickup" as const, data: { ...data, statusPengangkutan: pengangkutan[0]?.status ?? null } };
      }
      const pelanggan = await tx.pelanggan.findFirst({
        where: { id, tenantId: context.tenantId, deletedAt: null, ...estate },
        select: {
          ...customerAdministrativeFields,
          sumberAkuisisi: context.role !== "kasir",
          komisiRate: context.role !== "kasir",
          wilayah: {
            select: { id: true, nama: true, kode: true, rt: true, rw: true, kelurahan: true,
              kecamatan: true, kota: true, kelurahanId: true, zonaId: true,
              zona: { select: { id: true, nama: true, warna: true, keterangan: true } },
            },
          },
          kelurahan: { select: { id: true, nama: true, kode: true, kecamatan: true, kota: true } },
          paket: { select: { id: true, kode: true, nama: true, harga: true, deskripsi: true } },
          indukKolektif: context.estateScope === "single_estate" ? false : {
            select: { id: true, nama: true, noTelepon: true, kodePelanggan: true, namaGrupKolektif: true },
          },
          anggotaKolektif: {
            where: { tenantId: context.tenantId, deletedAt: null, ...estate },
            select: {
              id: true,
              nama: true,
              noTelepon: true,
              kodePelanggan: true,
              alamat: true,
              status: true,
              customTarif: true,
            },
          },
          jadwal: context.estateScope === "single_estate" ? false : {
            where: { aktif: true, tenantId: context.tenantId, rute: { is: { tenantId: context.tenantId } } },
            select: { id: true, hari: true, jam: true, aktif: true,
              rute: { select: { id: true, nama: true, jam: true,
                kendaraan: { select: { id: true, nama: true, platNomor: true, jenis: true } },
              } },
            },
          },
          tagihan: { where: { tenantId: context.tenantId, deletedAt: null }, orderBy: [{ tahun: "desc" }, { bulan: "desc" }], take: 12,
            select: { id: true, bulan: true, tahun: true, jumlah: true, status: true, jatuhTempo: true, tanggalLunas: true } },
          pembayaran: { where: { tenantId: context.tenantId, tagihan: { is: { tenantId: context.tenantId, pelangganId: id } } }, orderBy: { createdAt: "desc" }, take: 12,
            select: { id: true, jumlah: true, metode: true, status: true, createdAt: true, buktiBayar: true } },
          pengangkutan: { where: { tenantId: context.tenantId, deletedAt: null }, orderBy: { tanggal: "desc" }, take: 20,
            select: { id: true, tanggal: true, status: true, catatan: true } },
          komplain: { where: { tenantId: context.tenantId }, orderBy: { createdAt: "desc" }, take: 10,
            select: { id: true, jenis: true, deskripsi: true, status: true, createdAt: true } },
        },
      });

      if (!pelanggan) return null;

      return { kind: "admin" as const, data: pelanggan, singleEstate: context.estateScope === "single_estate" };
    });
    if (!result.ok) return result.response;
    if (!result.data) {
      return NextResponse.json({ error: "Pelanggan tidak ditemukan" }, { status: 404 });
    }

    if (result.data.kind === "pickup") {
      return NextResponse.json(result.data.data, { headers: { "Cache-Control": "private, no-store" } });
    }
    const pelanggan = result.data.data;
    return NextResponse.json({
      ...pelanggan,
      ...(result.data.singleEstate ? { jadwal: [] } : {}),
      // Expose resource-scoped routes, never internal references or legacy URLs.
      fotoRumah: pelanggan.fotoRumah?.trim() ? `/api/pelanggan/${pelanggan.id}/foto` : null,
      pembayaran: pelanggan.pembayaran.map((payment) => ({
        ...payment,
        buktiBayar: payment.buktiBayar?.trim() ? `/api/pembayaran/${payment.id}/bukti` : null,
      })),
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("GET /api/pelanggan/[id] error:", error);
    return NextResponse.json({ error: "Gagal mengambil pelanggan" }, { status: 500 });
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // Legacy survey writes lack an authoritative assignment and scoped tx.
    // Block them before any global reads until the write boundary is migrated.
    const authorization = await requireTenantContext(request, "admin");
    if (!authorization.success) return authorization.response;
    if (authorization.context.user.role === "petugas") {
      return NextResponse.json({ error: "Penugasan survei belum tersedia" }, { status: 403 });
    }
    const id = parseInt((await params).id, 10);
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "ID pelanggan tidak valid" }, { status: 400 });
    }
    const body = await request.json();
    const {
      nama,
      noTelepon,
      kodePelanggan,
      syncKodePelanggan,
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
      kelurahanId,
      paketId,
      status,
      catatan,
      houseId: rawHouseId,
    } = body;

    const session = await getSession(request);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const targetPelanggan = await prisma.pelanggan.findUnique({ where: { id } });
    if (!targetPelanggan) {
      return NextResponse.json({ error: "Pelanggan tidak ditemukan" }, { status: 404 });
    }
    const tenantAccess = await checkPelangganTenantAccess(request, session, targetPelanggan.tenantId);
    if (tenantAccess.error) return tenantAccess.error;
    const recordTenantId = targetPelanggan.tenantId ?? tenantAccess.effectiveTenantId;
    const currentTenantId = recordTenantId;

    // Normalisasi dan deteksi perubahan No. Telepon / WhatsApp & Kode Pelanggan
    let newPhone: string | undefined = undefined;
    if (noTelepon !== undefined) {
      newPhone = String(noTelepon).trim();
    }

    let newKode: string | undefined = undefined;
    if (kodePelanggan !== undefined && String(kodePelanggan).trim() !== "") {
      newKode = String(kodePelanggan).trim();
    }

    // Deteksi apakah kode pelanggan saat ini berbasis nomor telepon (misal: sama persis, selisih prefix, atau numeric)
    const oldKodeIsPhone = Boolean(
      targetPelanggan.kodePelanggan &&
      (targetPelanggan.kodePelanggan === targetPelanggan.noTelepon ||
       targetPelanggan.kodePelanggan.replace(/\D/g, "") === (targetPelanggan.noTelepon || "").replace(/\D/g, "") ||
       /^(08|628|\+628|\d{9,15})$/.test(targetPelanggan.kodePelanggan.trim()))
    );

    // Sinkronkan kode pelanggan jika:
    // a) syncKodePelanggan secara eksplisit bernilai true
    // b) syncKodePelanggan tidak diset, tapi nomor telepon diubah dan kode pelanggan lama berbasis nomor telepon
    const shouldSyncKode = syncKodePelanggan === true || (syncKodePelanggan === undefined && oldKodeIsPhone);

    if (newPhone !== undefined && newPhone !== targetPelanggan.noTelepon) {
      // Cek apakah nomor telepon baru sudah dipakai oleh pelanggan lain
      const conflictPhone = await prisma.pelanggan.findFirst({
        where: {
          id: { not: id },
          deletedAt: null,
          noTelepon: newPhone,
        },
        select: { id: true, nama: true },
      });
      if (conflictPhone) {
        return NextResponse.json(
          { error: `Nomor WhatsApp ${newPhone} sudah digunakan oleh pelanggan "${conflictPhone.nama}".` },
          { status: 400 }
        );
      }

      if (shouldSyncKode && !newKode) {
        newKode = newPhone;
      }
    }

    if (newKode !== undefined && newKode !== targetPelanggan.kodePelanggan) {
      // Cek apakah kode pelanggan baru sudah dipakai oleh pelanggan lain
      const conflictKode = await prisma.pelanggan.findFirst({
        where: {
          id: { not: id },
          deletedAt: null,
          kodePelanggan: newKode,
        },
        select: { id: true, nama: true },
      });
      if (conflictKode) {
        return NextResponse.json(
          { error: `Kode Pelanggan ${newKode} sudah digunakan oleh pelanggan "${conflictKode.nama}".` },
          { status: 400 }
        );
      }
    }

    // Petugas (role petugas) hanya boleh melalui jabatan survei,
    // hanya mengubah field survei — bukan data keuangan/sebarang,
    // dan hanya untuk pelanggan di wilayahnya sendiri.
    if (session && session.role === "petugas") {
      const profil = await prisma.petugas.findUnique({
        where: { userId: session.id },
        select: { jabatan: true },
      });
      if (!profil) {
        return NextResponse.json(
          { error: "Akun belum ter-link ke profil petugas" },
          { status: 403 }
        );
      }
      if (!(profil.jabatan || "").split(",").includes("survei")) {
        return NextResponse.json(
          { error: "Jabatan Anda tidak berwenang mengubah data pelanggan" },
          { status: 403 }
        );
      }
      // Petugas survei hanya boleh mengubah pelanggan di KELURAHAN-nya sendiri
      {
        const kelurahanId = await getPetugasKelurahan(session.id);
        const target = await prisma.pelanggan.findUnique({
          where: { id },
          select: { kelurahanId: true },
        });
        if (!target) {
          return NextResponse.json({ error: "Pelanggan tidak ditemukan" }, { status: 404 });
        }
        if (!kelurahanId || target.kelurahanId !== kelurahanId) {
          return NextResponse.json(
            { error: "Pelanggan di luar wilayah Anda" },
            { status: 403 }
          );
        }
      }
      // Whitelist: petugas survei hanya boleh menyentuh field survei + aktivasi.
      // kelurahanId TIDAK termasuk — pindah kelurahan hanya wewenang admin.
      const fieldSurvei: Record<string, unknown> = {};
      if (fotoRumah !== undefined && !fotoRumah.startsWith("/api/pelanggan/")) {
        fieldSurvei.fotoRumah = await persistBase64Image(fotoRumah, "pelanggan", currentTenantId);
      }
      if (patokanLokasi !== undefined) fieldSurvei.patokanLokasi = patokanLokasi;
      if (latitude !== undefined) fieldSurvei.latitude = latitude ? parseFloat(latitude) : null;
      if (longitude !== undefined) fieldSurvei.longitude = longitude ? parseFloat(longitude) : null;
      if (koordinatSumber !== undefined) fieldSurvei.koordinatSumber = koordinatSumber || null;
      if (koordinatAkurasi !== undefined) fieldSurvei.koordinatAkurasi = koordinatAkurasi ? parseFloat(koordinatAkurasi) : null;
      if (alamat !== undefined) fieldSurvei.alamat = alamat;
      if (rtRw !== undefined) fieldSurvei.rtRw = rtRw;
      if (newPhone !== undefined) fieldSurvei.noTelepon = newPhone;
      if (newKode !== undefined) fieldSurvei.kodePelanggan = newKode;
      if (penanggungjawab !== undefined) fieldSurvei.penanggungjawab = penanggungjawab;
      if (referal !== undefined) fieldSurvei.referal = referal;
      if (catatan !== undefined) fieldSurvei.catatan = catatan;
      // Petugas lapangan / referral DILARANG mengaktifkan pelanggan!
      // Status aktivasi dan penentuan zona mutlak hak Admin Pusat.

      const hasil = await prisma.pelanggan.update({
        where: { id },
        data: fieldSurvei,
        include: { wilayah: true, paket: true },
      });
      await logAudit("update", "Pelanggan", id, { id }, { nama: hasil.nama, status: hasil.status, sumber: "survei_petugas" });
      return NextResponse.json(hasil);
    }

    const data: Record<string, unknown> = {};
    if (!targetPelanggan.tenantId) {
      data.tenantId = recordTenantId;
    }
    if (nama !== undefined) data.nama = nama;
    if (newPhone !== undefined) data.noTelepon = newPhone;
    if (newKode !== undefined) data.kodePelanggan = newKode;
    if (kategori !== undefined) data.kategori = kategori;
    if (alamat !== undefined) data.alamat = alamat;
    if (rtRw !== undefined) data.rtRw = rtRw;
    if (fotoRumah !== undefined && !fotoRumah.startsWith("/api/pelanggan/")) {
      data.fotoRumah = await persistBase64Image(fotoRumah, "pelanggan", currentTenantId);
    }
    if (patokanLokasi !== undefined) data.patokanLokasi = patokanLokasi;
    if (latitude !== undefined) data.latitude = latitude ? parseFloat(latitude) : null;
    if (longitude !== undefined) data.longitude = longitude ? parseFloat(longitude) : null;
    if (koordinatSumber !== undefined) data.koordinatSumber = koordinatSumber || null;
    if (koordinatAkurasi !== undefined) data.koordinatAkurasi = koordinatAkurasi ? parseFloat(koordinatAkurasi) : null;
    if (penanggungjawab !== undefined) data.penanggungjawab = penanggungjawab;
    if (referal !== undefined) data.referal = referal;
    if (body.customTarif !== undefined) data.customTarif = body.customTarif ? parseFloat(body.customTarif) : null;
    if (body.createdAt !== undefined) data.createdAt = body.createdAt ? new Date(body.createdAt) : undefined;
    if (status !== undefined) data.status = status;
    if (catatan !== undefined) data.catatan = catatan;
    if (kelurahanId !== undefined) {
      data.kelurahanId = kelurahanId ? parseInt(kelurahanId) : null;
    }
    if (body.wilayahId !== undefined) {
      data.wilayahId = body.wilayahId ? parseInt(body.wilayahId) : null;
    }
    if (paketId !== undefined) data.paketId = paketId ? parseInt(paketId) : null;
    if (body.skemaBayar !== undefined) data.skemaBayar = body.skemaBayar;
    if (body.indukKolektifId !== undefined) data.indukKolektifId = body.indukKolektifId ? parseInt(body.indukKolektifId) : null;
    if (body.namaGrupKolektif !== undefined) data.namaGrupKolektif = body.namaGrupKolektif || null;

    const parsedHouseId = parseHouseIdInput(rawHouseId);
    if (parsedHouseId === null) {
      data.houseId = null;
    }

    // Penentuan Zona Area Pickup oleh Admin Pusat (dengan auto-resolusi server-side dari Rute)
    let resolvedZonaId = body.zonaId ? parseInt(body.zonaId) : null;
    if (!resolvedZonaId && body.ruteId) {
      const matchedRoute = await prisma.rute.findUnique({
        where: { id: parseInt(body.ruteId) },
        select: { zonaId: true },
      });
      if (matchedRoute?.zonaId) {
        resolvedZonaId = matchedRoute.zonaId;
      }
    }

    if (resolvedZonaId) {
      const zid = resolvedZonaId;
      const currentPel = await prisma.pelanggan.findUnique({
        where: { id },
        select: { wilayahId: true, kelurahanId: true, rtRw: true },
      });
      const targetWId = data.wilayahId !== undefined ? (data.wilayahId as number | null) : currentPel?.wilayahId;

      if (targetWId) {
        // Hubungkan wilayah yang sudah ada ke zona ini
        await prisma.wilayah.update({
          where: { id: targetWId },
          data: { zonaId: zid },
        });
        data.wilayahId = targetWId;
      } else {
        const targetKel = (data.kelurahanId as number | null) ?? currentPel?.kelurahanId;
        if (targetKel) {
          let w = await prisma.wilayah.findFirst({
            where: { kelurahanId: targetKel, zonaId: zid },
          });
          if (!w) {
            const zona = await prisma.zona.findUnique({ where: { id: zid }, select: { nama: true } });
            w = await prisma.wilayah.create({
              data: {
                nama: currentPel?.rtRw ? `RT/RW ${currentPel.rtRw}` : (zona?.nama || `Zona ${zid}`),
                kelurahanId: targetKel,
                zonaId: zid,
                tenantId: recordTenantId,
              },
            });
          }
          data.wilayahId = w.id;
        }
      }
    }

    // Penugasan Mobil Armada Pickup, Rute, dan Jadwal Pengangkutan (bisa memilih lebih dari 1 hari)
    if (body.ruteId || body.kendaraanId || body.petugasId || body.hari || body.jadwalHari) {
      await tetapkanJadwalDanPetugasPelanggan({
        pelangganId: id,
        kelurahanId: data.kelurahanId !== undefined ? (data.kelurahanId as number | null) : null,
        zonaId: resolvedZonaId,
        kendaraanId: body.kendaraanId ? parseInt(body.kendaraanId) : null,
        petugasId: body.petugasId ? parseInt(body.petugasId) : null,
        ruteId: body.ruteId ? parseInt(body.ruteId) : null,
        hari: body.hari || body.jadwalHari,
        jam: body.jam,
      });
    }

    const oldPel = await prisma.pelanggan.findUnique({
      where: { id },
      select: { status: true },
    });

    const runAtomicUpdate = async <T>(work: (dbTx: typeof prisma) => Promise<T>): Promise<T> =>
      typeof prisma.$transaction === "function"
        ? prisma.$transaction((tx) => work(tx as unknown as typeof prisma))
        : work(prisma);

    const pelanggan = await runAtomicUpdate(async (tx) => {
      let nextHouseTarget: ValidatedHouseTarget | null | undefined =
        parsedHouseId === null ? null : undefined;
      if (typeof parsedHouseId === "number") {
        const validated = await validateHouseForTenant(tx, {
          tenantId: recordTenantId,
          houseId: parsedHouseId,
          excludeCustomerId: id,
        });
        data.houseId = validated.id;
        nextHouseTarget = validated;
      }

      const updated = await tx.pelanggan.update({
        where: { id },
        data,
        include: {
          wilayah: { include: { zona: true } },
          kelurahan: true,
          paket: true,
          house: { select: { id: true, estateId: true, kode: true } },
          jadwal: {
            where: { aktif: true },
            include: { rute: { include: { kendaraan: true, petugas: { omit: { trackingToken: true } } } } },
          },
        },
      });

      if (nextHouseTarget !== undefined && nextHouseTarget?.id !== targetPelanggan.houseId) {
        await syncCustomerOccupancy(tx, {
          tenantId: recordTenantId,
          customerId: updated.id,
          nextHouseId: nextHouseTarget ? nextHouseTarget.id : null,
          estateId: nextHouseTarget ? nextHouseTarget.estateId : null,
        });
      }

      return updated;
    });

    // Jika status diubah menjadi aktif (approval oleh admin pusat)
    if (data.status === "aktif" && oldPel?.status === "calon") {
      // 1. Auto-generate tagihan perdana
      try {
        const now = new Date();
        const bulan = now.getMonth() + 1;
        const tahun = now.getFullYear();

        const existingTagihan = await prisma.tagihan.findUnique({
          where: { pelangganId_bulan_tahun: { pelangganId: pelanggan.id, bulan, tahun } },
        });

        if (!existingTagihan) {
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

          const tagihanPerdana = await prisma.tagihan.create({
            data: {
              tenantId: recordTenantId,
              pelangganId: pelanggan.id,
              bulan,
              tahun,
              jumlah: tarif,
              status: "belum_bayar",
              jatuhTempo: hitungJatuhTempoKonsumen(pelanggan.createdAt, bulan, tahun),
              keterangan: `Tagihan perdana (Approval Admin Pusat)`,
              noInvoice: generateNoInvoice(pelanggan.kodePelanggan, bulan, tahun),
            },
          });

          // Send WA notification for the first bill
          if (pelanggan.noTelepon) {
            const { kirimNotifikasi, buildTagihanWa, templateTagihanBaru } = await import("@/lib/wa");
            const tagihanWa = buildTagihanWa(
              {
                ...tagihanPerdana,
                kodePelanggan: pelanggan.kodePelanggan,
                paket: pelanggan.paket?.nama || undefined,
              },
              pelanggan.nama
            );
            const tmpl = await templateTagihanBaru(tagihanWa);
            // Customize the title and message slightly to welcome them
            tmpl.judul = `Pendaftaran Disetujui & Tagihan Perdana — ${tagihanWa.periode}`;
            tmpl.pesan = `*PENDAFTARAN DISETUJUI ✅*\n\nHalo ${pelanggan.nama}, pendaftaran layanan pengangkutan sampah Anda telah disetujui.\n\n` + tmpl.pesan;

            await kirimNotifikasi({
              tipe: "tagihan_baru",
              judul: tmpl.judul,
              pesan: tmpl.pesan,
              pelangganId: pelanggan.id,
              noTelepon: pelanggan.noTelepon,
              tenantId: pelanggan.tenantId ?? recordTenantId ?? null,
            });
          }
        }
      } catch (errTagihan) {
        console.error("Gagal auto-generate tagihan approval:", errTagihan);
      }

      // 2. Kirim Notifikasi WhatsApp Approval
      try {
        const tDisetujui = await templatePendaftaranDisetujui(pelanggan.nama, pelanggan.kodePelanggan);
        await kirimNotifikasi({
          tipe: "approval",
          judul: tDisetujui.judul,
          pesan: tDisetujui.pesan,
          noTelepon: pelanggan.noTelepon,
          pelangganId: pelanggan.id,
          tenantId: pelanggan.tenantId ?? recordTenantId ?? null,
        });
      } catch (errWa) {
        console.error("Gagal kirim WA approval:", errWa);
      }
    }

    // Jika kodePelanggan berubah, perbarui noInvoice pada tagihan yang masih belum_bayar
    if (data.kodePelanggan && data.kodePelanggan !== targetPelanggan.kodePelanggan) {
      try {
        const unpaidBills = await prisma.tagihan.findMany({
          where: {
            pelangganId: id,
            status: "belum_bayar",
            deletedAt: null,
          },
          select: { id: true, bulan: true, tahun: true },
        });

        for (const bill of unpaidBills) {
          const newNoInvoice = generateNoInvoice(String(data.kodePelanggan), bill.bulan, bill.tahun);
          const existingInv = await prisma.tagihan.findUnique({
            where: { noInvoice: newNoInvoice },
            select: { id: true },
          });
          if (!existingInv || existingInv.id === bill.id) {
            await prisma.tagihan.update({
              where: { id: bill.id },
              data: { noInvoice: newNoInvoice },
            });
          }
        }
      } catch (errInvoice) {
        console.error("Gagal sinkronisasi noInvoice tagihan berjalan:", errInvoice);
      }
    }

    await logAudit("update", "Pelanggan", id, { id }, { nama: pelanggan.nama, status: pelanggan.status });

    const normalizedFotoRumah =
    pelanggan.fotoRumah && pelanggan.fotoRumah.startsWith("uploads/")
      ? `/${pelanggan.fotoRumah}`
      : pelanggan.fotoRumah;

  return NextResponse.json({
    ...pelanggan,
    fotoRumah: normalizedFotoRumah,
  });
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
    console.error("PUT /api/pelanggan/[id] error:", err);
    return NextResponse.json({ error: "Gagal mengupdate pelanggan" }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const id = Number((await params).id);
    if (!Number.isSafeInteger(id) || id <= 0) {
      return NextResponse.json({ error: "ID pelanggan tidak valid" }, { status: 400 });
    }

    const result = await withTenantRequest(request, "admin", async (tx, context) => {
      const pelanggan = await tx.pelanggan.findFirst({
        where: { id, tenantId: context.tenantId, deletedAt: null },
        select: { id: true, nama: true, kodePelanggan: true },
      });
      if (!pelanggan) return null;
      const now = new Date();
      // 1. Soft delete data pelanggan & update status menjadi nonaktif
      await tx.pelanggan.update({
        where: { id },
        data: {
          deletedAt: now,
          status: "nonaktif",
        },
      });

      // 2. Batalkan seluruh sesi pembayaran pending pada tagihan yang belum lunas
      await tx.pembayaran.updateMany({
        where: {
          pelangganId: id,
          tenantId: context.tenantId,
          status: "pending",
          tagihan: {
            status: { in: ["belum_bayar", "tunggakan"] },
          },
        },
        data: {
          status: "ditolak",
          catatan: "Dibatalkan otomatis: Pelanggan telah dihapus dari sistem",
        },
      });

      // 3. Batalkan & soft-delete seluruh tagihan yang belum lunas (belum_bayar & tunggakan)
      //    Tagihan yang SUDAH LUNAS tetap dipertahankan utuh demi integritas pembukuan kas
      const unpaidBills = await tx.tagihan.updateMany({
        where: {
          pelangganId: id,
          tenantId: context.tenantId,
          status: { in: ["belum_bayar", "tunggakan"] },
          deletedAt: null,
        },
        data: {
          status: "dibatalkan",
          deletedAt: now,
          keterangan: "Dibatalkan otomatis: Pelanggan telah dihapus dari sistem",
        },
      });

      // 4. Nonaktifkan seluruh jadwal penjemputan armada terkait pelanggan ini
      await tx.jadwal.updateMany({
        where: { pelangganId: id, tenantId: context.tenantId },
        data: { aktif: false },
      });

      await logAudit(
        "delete",
        "Pelanggan",
        id,
        { nama: pelanggan.nama, kodePelanggan: pelanggan.kodePelanggan },
        { canceledBillsCount: unpaidBills.count },
        { tx, tenantId: context.tenantId }
      );
      return { canceledBillsCount: unpaidBills.count };
    });
    if (!result.ok) return result.response;
    if (!result.data) {
      return NextResponse.json({ error: "Pelanggan tidak ditemukan" }, { status: 404 });
    }

    return NextResponse.json({
      message: `Pelanggan berhasil dihapus. ${result.data.canceledBillsCount} tagihan belum lunas otomatis dibatalkan.`,
      canceledBillsCount: result.data.canceledBillsCount,
    });
  } catch (error) {
    console.error("DELETE /api/pelanggan/[id] error:", error);
    return NextResponse.json({ error: "Gagal menghapus pelanggan" }, { status: 500 });
  }
}
