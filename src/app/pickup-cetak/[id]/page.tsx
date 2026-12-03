import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { hasRole } from "@/lib/rbac";
import { prisma } from "@/lib/prisma";
import TombolCetak from "@/components/TombolCetak";
import {
  companyInfo,
  formatRupiahSkylite,
  formatTanggalWaktuIndo,
  labelMetodePembayaran,
  terbilangRupiah,
} from "@/lib/invoice-format";
import {
  isCashPickupMethod,
  resolveEffectiveAmount,
  resolveEffectivePaymentMethod,
} from "@/lib/pickup-helpers";
import "../../kwitansi/kwitansi.css";

/**
 * /pickup-cetak/[id] — Nota / Kwitansi Kasir Layanan Pickup Sekali Angkut (printable).
 * Hanya untuk kasir / admin / superadmin.
 */
export default async function PickupCetakPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getSession();
  if (!session || !hasRole(session, "kasir")) redirect("/login");

  const orderId = Number((await params).id);
  if (!Number.isInteger(orderId) || orderId <= 0) notFound();

  const order = await prisma.pesananPickup.findUnique({
    where: { id: orderId },
    include: {
      kategoriPickup: true,
      petugas: { select: { id: true, nama: true, noTelepon: true } },
      kendaraan: { select: { id: true, nama: true, platNomor: true, jenis: true } },
      tenant: { select: { id: true, namaMitra: true, alamat: true, noTelepon: true } },
    },
  });

  if (!order) notFound();
  if (
    session.role !== "superadmin" &&
    session.tenantId &&
    order.tenantId &&
    order.tenantId !== session.tenantId
  ) {
    notFound();
  }

  const fallbackPerusahaan = companyInfo();
  const namaMitra = order.tenant?.namaMitra || fallbackPerusahaan.nama;
  const alamatMitra = order.tenant?.alamat || fallbackPerusahaan.alamat;
  const effectiveAmount = resolveEffectiveAmount(order);
  const metodeAktual = resolveEffectivePaymentMethod(order);
  const metodeLabel =
    metodeAktual === "cod" ? "COD (Bayar di Tempat)" : labelMetodePembayaran(metodeAktual);

  const statusBadge =
    order.status === "dibatalkan"
      ? "DIBATALKAN"
      : order.statusBayar === "lunas"
      ? "LUNAS / TERVERIFIKASI"
      : "BELUM BAYAR (TAGIHAN)";

  const setoranLabel =
    order.statusBayar !== "lunas"
      ? "Menunggu Pembayaran"
      : isCashPickupMethod(metodeAktual)
      ? order.setoranStatus === "sudah_disetor"
        ? "Masuk Laci Kasir"
        : "Dipegang Driver (Belum Setor)"
      : "Non-Tunai (Bank/QRIS)";

  return (
    <div className="kwitansi-page-bg">
      <div className="kwitansi-wrapper">
        <div className="kwitansi-toolbar">
          <div className="kwitansi-toolbar-title">
            Nota Pickup {order.noOrder} — {order.namaPemesan}
          </div>
          <div className="kwitansi-toolbar-actions">
            <TombolCetak label="Cetak / Unduh PDF" />
            <Link href="/pickup-insidental" className="toolbar-link">
              &larr; Kembali ke Pickup Insidental
            </Link>
          </div>
        </div>

        <div className="kwitansi-sheet">
          <div style={{ padding: "24px 28px", borderBottom: "2px solid #000" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "16px", flexWrap: "wrap" }}>
              <div>
                <div style={{ fontSize: "11px", fontWeight: 800, letterSpacing: "0.08em", color: "#047857" }}>
                  NOTA LAYANAN PICKUP SEKALI ANGKUT
                </div>
                <h1 style={{ fontSize: "20px", fontWeight: 900, margin: "4px 0" }}>{namaMitra}</h1>
                <p style={{ fontSize: "12px", color: "#475569", margin: 0 }}>{alamatMitra}</p>
              </div>
              <div style={{ textAlign: "right" }}>
                <div style={{ fontSize: "12px", fontFamily: "monospace", fontWeight: 800 }}>
                  {order.noOrder}
                </div>
                <div
                  style={{
                    display: "inline-block",
                    marginTop: "6px",
                    padding: "4px 10px",
                    border: "2px solid #000",
                    fontSize: "11px",
                    fontWeight: 900,
                    background:
                      order.statusBayar === "lunas"
                        ? "#d1fae5"
                        : order.status === "dibatalkan"
                        ? "#ffe4e6"
                        : "#fef3c7",
                  }}
                >
                  {statusBadge}
                </div>
              </div>
            </div>
          </div>

          <div style={{ padding: "20px 28px", fontSize: "13px", lineHeight: 1.55 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: "18px" }}>
              <tbody>
                <tr>
                  <td style={{ width: "36%", padding: "4px 0", color: "#475569" }}>Nama Pemesan</td>
                  <td style={{ padding: "4px 0", fontWeight: 700 }}>
                    {order.namaPemesan} ({order.noTelepon})
                  </td>
                </tr>
                <tr>
                  <td style={{ padding: "4px 0", color: "#475569" }}>Alamat Penjemputan</td>
                  <td style={{ padding: "4px 0" }}>
                    {order.alamat}
                    {order.kelurahan ? `, Kel. ${order.kelurahan}` : ""}
                    {order.kecamatan ? `, Kec. ${order.kecamatan}` : ""}
                    {order.patokan ? ` (Patokan: ${order.patokan})` : ""}
                  </td>
                </tr>
                <tr>
                  <td style={{ padding: "4px 0", color: "#475569" }}>Jadwal Penjemputan</td>
                  <td style={{ padding: "4px 0" }}>
                    {new Date(order.tanggalJemput).toLocaleDateString("id-ID", {
                      dateStyle: "long",
                    })}{" "}
                    · Shift {(order.waktuJemput || "fleksibel").toUpperCase()}
                  </td>
                </tr>
                <tr>
                  <td style={{ padding: "4px 0", color: "#475569" }}>Petugas / Armada</td>
                  <td style={{ padding: "4px 0" }}>
                    {order.petugas?.nama || "Belum ditugaskan"}
                    {order.kendaraan
                      ? ` · ${order.kendaraan.nama} (${order.kendaraan.platNomor || "-"})`
                      : ""}
                  </td>
                </tr>
              </tbody>
            </table>

            <table style={{ width: "100%", borderCollapse: "collapse", border: "1.5px solid #0f172a" }}>
              <thead>
                <tr style={{ background: "#f1f5f9", borderBottom: "1.5px solid #0f172a" }}>
                  <th style={{ textAlign: "left", padding: "8px 12px", fontSize: "12px" }}>
                    Rincian Layanan &amp; Penyesuaian
                  </th>
                  <th style={{ textAlign: "right", padding: "8px 12px", fontSize: "12px" }}>
                    Nominal
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr style={{ borderBottom: "1px solid #e2e8f0" }}>
                  <td style={{ padding: "8px 12px" }}>
                    <b>{order.kategoriPickup?.nama || "Pickup Sampah"}</b>
                    <div style={{ fontSize: "11px", color: "#475569" }}>
                      Muatan: {order.estimasiMuatan}
                    </div>
                  </td>
                  <td style={{ padding: "8px 12px", textAlign: "right", fontFamily: "monospace" }}>
                    {formatRupiahSkylite(order.estimasiBiaya)}
                  </td>
                </tr>
                {(order.biayaTambahan ?? 0) > 0 && (
                  <tr style={{ borderBottom: "1px solid #e2e8f0" }}>
                    <td style={{ padding: "8px 12px" }}>Biaya Tambahan</td>
                    <td style={{ padding: "8px 12px", textAlign: "right", fontFamily: "monospace" }}>
                      +{formatRupiahSkylite(order.biayaTambahan)}
                    </td>
                  </tr>
                )}
                {(order.diskon ?? 0) > 0 && (
                  <tr style={{ borderBottom: "1px solid #e2e8f0" }}>
                    <td style={{ padding: "8px 12px" }}>Diskon / Potongan</td>
                    <td style={{ padding: "8px 12px", textAlign: "right", fontFamily: "monospace" }}>
                      -{formatRupiahSkylite(order.diskon)}
                    </td>
                  </tr>
                )}
                <tr style={{ background: "#ecfdf5", fontWeight: 900 }}>
                  <td style={{ padding: "10px 12px", borderTop: "1.5px solid #0f172a" }}>
                    TOTAL TAGIHAN
                  </td>
                  <td
                    style={{
                      padding: "10px 12px",
                      textAlign: "right",
                      borderTop: "1.5px solid #0f172a",
                      fontSize: "15px",
                      fontFamily: "monospace",
                    }}
                  >
                    {formatRupiahSkylite(effectiveAmount)}
                  </td>
                </tr>
              </tbody>
            </table>

            <div style={{ marginTop: "12px", padding: "10px 12px", background: "#f8fafc", border: "1px solid #cbd5e1", fontSize: "12px" }}>
              <div>
                <b>Terbilang:</b> <i>{terbilangRupiah(effectiveAmount)}</i>
              </div>
              <div style={{ marginTop: "4px", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
                <span>
                  <b>Metode:</b> {metodeLabel}
                </span>
                <span>
                  <b>Kas Register:</b> {setoranLabel}
                </span>
                {order.jumlahDibayar !== null && order.jumlahDibayar !== undefined && (
                  <span>
                    <b>Diterima:</b> {formatRupiahSkylite(order.jumlahDibayar)} · <b>Kembali:</b>{" "}
                    {formatRupiahSkylite(order.kembalian ?? 0)}
                  </span>
                )}
              </div>
              {order.alasanPenyesuaianHarga && (
                <div style={{ marginTop: "4px", color: "#475569" }}>
                  <b>Catatan Tarif:</b> {order.alasanPenyesuaianHarga}
                </div>
              )}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "24px", marginTop: "28px", textAlign: "center", fontSize: "12px" }}>
              <div>
                <p style={{ marginBottom: "52px" }}>Pemesan,</p>
                <p style={{ fontWeight: 700 }}>({order.namaPemesan})</p>
              </div>
              <div>
                <p style={{ marginBottom: "52px" }}>Petugas / Kasir {namaMitra},</p>
                <p style={{ fontWeight: 700 }}>({order.petugas?.nama || session.nama})</p>
              </div>
            </div>

            <div style={{ marginTop: "18px", paddingTop: "10px", borderTop: "1px dashed #cbd5e1", fontSize: "11px", color: "#64748b", display: "flex", justifyContent: "space-between" }}>
              <span>Dicetak oleh: {session.nama}</span>
              <span>{formatTanggalWaktuIndo(new Date())} WIB</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
