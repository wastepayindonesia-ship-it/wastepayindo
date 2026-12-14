"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  X,
  Check,
  MessageCircle,
  RefreshCw,
  Pencil,
  ExternalLink,
  Receipt,
  Image as ImageIcon,
  CreditCard,
  Clock,
  AlertCircle,
} from "lucide-react";
import { formatRupiah, formatDate } from "@/lib/utils";
import { getBrandConfig } from "@/lib/brand";
import { hitungRincian, buildDirectWaLinkTagihan } from "@/lib/invoice-format";
import { duitkuChannelLabel } from "@/lib/duitku-channels";

export interface EmbrixTagihanItem {
  id: number;
  noInvoice?: string;
  bulan: number;
  tahun: number;
  jumlah: number;
  denda?: number;
  status: string;
  jatuhTempo: string;
  tanggalLunas?: string;
  pelanggan: {
    id: number;
    nama: string;
    alamat: string;
    noTelepon: string;
    kodePelanggan?: string;
    kategori?: string;
    rtRw?: string | null;
    kelurahan?: { id: number; nama: string; kecamatan?: string | null } | null;
    wilayah?: {
      id: number;
      nama: string;
      zona?: { id: number; nama: string; warna?: string | null } | null;
    } | null;
  };
  pembayaran: {
    id: number;
    jumlah: number;
    metode: string;
    status: string;
    createdAt: string;
    buktiBayar?: string | null;
  }[];
}

const METODE_LABEL: Record<string, string> = {
  tunai: "Tunai",
  transfer: "Transfer Bank",
  ewallet: "E-Wallet",
  qris: "QRIS",
  virtual_account: "Virtual Account",
  duitku: "Payment Gateway",
};

function labelMetode(metode: string) {
  if (metode.startsWith("duitku")) {
    return duitkuChannelLabel(metode.replace(/^duitku(\s*[:|-]\s*)?/, ""));
  }
  return METODE_LABEL[metode] || metode;
}

export function getStatusPillInfo(t: EmbrixTagihanItem, nowMs: number) {
  const isPaid = t.status === "lunas";
  if (isPaid) {
    return { label: "Lunas", toneClass: "em-pill-good", overdueDays: 0 };
  }
  const dueMs = new Date(t.jatuhTempo).getTime();
  const overdueDays =
    Number.isFinite(dueMs) && dueMs < nowMs
      ? Math.max(1, Math.floor((nowMs - dueMs) / 86400000))
      : 0;
  if (t.status === "tunggakan" || overdueDays > 0) {
    return { label: "Tunggakan", toneClass: "em-pill-bad", overdueDays };
  }
  return { label: "Belum Bayar", toneClass: "em-pill-warn", overdueDays: 0 };
}

interface EmbrixInvoiceDrawerProps {
  invoice: EmbrixTagihanItem | null;
  bulanLabel: string;
  isPetugas: boolean;
  checkingGatewayId: number | null;
  onClose: () => void;
  onBayar: (t: EmbrixTagihanItem) => void;
  onCheckGateway: (tagihanId: number) => void;
  onEditNominal: (t: EmbrixTagihanItem) => void;
  onOpenBukti: (data: {
    url: string;
    nama: string;
    kode?: string;
    metode?: string;
    nominal?: number;
  }) => void;
}

export default function EmbrixInvoiceDrawer({
  invoice,
  bulanLabel,
  isPetugas,
  checkingGatewayId,
  onClose,
  onBayar,
  onCheckGateway,
  onEditNominal,
  onOpenBukti,
}: EmbrixInvoiceDrawerProps) {
  const brand = getBrandConfig();
  const [nowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!invoice) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [invoice, onClose]);

  if (!invoice) return null;

  const { label, toneClass, overdueDays } = getStatusPillInfo(invoice, nowMs);
  const isPaid = invoice.status === "lunas";
  const rincian = hitungRincian(invoice.jumlah, invoice.denda);
  const verifiedPayments = invoice.pembayaran.filter((pb) => pb.status === "terverifikasi");
  const primaryVerified = verifiedPayments[0];

  return (
    <div
      className="fixed inset-0 z-[9997] flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={`Detail Invoice ${invoice.noInvoice || invoice.id}`}
    >
      {/* Backdrop */}
      <div
        onClick={onClose}
        aria-hidden="true"
        className="fixed inset-0 bg-black/55 backdrop-blur-sm animate-in fade-in duration-150"
      />

      {/* Drawer / Mobile Bottom Sheet */}
      <div className="em-drawer animate-in duration-200">
        <div className="em-sheet-grip">
          <i />
        </div>

        <div className="em-drawer-head">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-xl font-bold tracking-tight text-[var(--em-ink)] truncate">
                {invoice.noInvoice || `INV-${invoice.id}`}
              </h2>
              <span className={`em-pill ${toneClass}`}>{label}</span>
            </div>
            <p className="text-xs text-[var(--em-muted)] mt-1 truncate">
              {invoice.pelanggan.nama} · {bulanLabel} {invoice.tahun}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup detail tagihan"
            className="w-9 h-9 rounded-xl bg-[var(--em-card-2)] hover:bg-[var(--em-well)] text-[var(--em-ink-2)] flex items-center justify-center transition shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="em-drawer-body space-y-4">
          {/* Paper Invoice Sheet */}
          <div className="em-paper">
            {isPaid && <span className="em-paper-stamp">LUNAS</span>}

            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-[var(--em-card)] border border-[var(--em-line)] p-1 flex items-center justify-center shrink-0 overflow-hidden">
                  <img
                    src={brand.logoUrl}
                    alt={brand.name}
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[var(--em-ink)] truncate">
                    {brand.name}
                  </div>
                  <div className="text-[11px] text-[var(--em-muted)] truncate">
                    {brand.city}
                  </div>
                </div>
              </div>

              <div className="text-right shrink-0">
                <div className="text-[10px] font-bold uppercase tracking-[0.06em] text-[var(--em-muted)]">
                  Kode Pelanggan
                </div>
                <div className="text-xs font-mono font-bold text-[var(--em-ink)]">
                  {invoice.pelanggan.kodePelanggan || "—"}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-3.5 border-y border-[var(--em-line)] text-xs">
              <div className="space-y-0.5 min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-[0.06em] text-[var(--em-muted)] mb-1">
                  Ditagihkan ke
                </div>
                <div className="font-semibold text-sm text-[var(--em-ink)]">
                  {invoice.pelanggan.nama}
                </div>
                <div className="text-[var(--em-muted)] font-mono">
                  {invoice.pelanggan.noTelepon || "—"}
                </div>
                {invoice.pelanggan.alamat && (
                  <div className="text-[var(--em-muted)] leading-snug">
                    {invoice.pelanggan.alamat}
                  </div>
                )}
                <div className="text-[var(--em-muted)] pt-0.5">
                  {[
                    invoice.pelanggan.kelurahan?.nama,
                    invoice.pelanggan.wilayah?.zona?.nama || invoice.pelanggan.wilayah?.nama,
                    invoice.pelanggan.rtRw,
                  ]
                    .filter(Boolean)
                    .join(" · ") || "—"}
                </div>
              </div>

              <div className="space-y-2">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-[0.06em] text-[var(--em-muted)]">
                    Periode Tagihan
                  </div>
                  <div className="font-semibold text-[var(--em-ink)]">
                    {bulanLabel} {invoice.tahun}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-[0.06em] text-[var(--em-muted)]">
                    Jatuh Tempo
                  </div>
                  <div
                    className="font-semibold"
                    style={{
                      color: overdueDays > 0 && !isPaid ? "var(--em-bad)" : "var(--em-ink)",
                    }}
                  >
                    {formatDate(invoice.jatuhTempo)}
                    {overdueDays > 0 && !isPaid && ` (${overdueDays} hari telat)`}
                  </div>
                </div>
              </div>
            </div>

            {/* Line Items */}
            <table className="w-full text-xs mt-3">
              <thead>
                <tr className="text-[var(--em-muted)] border-b border-[var(--em-line)]">
                  <th className="text-left py-2 font-semibold">Rincian</th>
                  <th className="text-right py-2 font-semibold">Nominal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--em-line)]">
                <tr>
                  <td className="py-2.5 text-[var(--em-ink)]">
                    Retribusi Layanan Kebersihan ({bulanLabel} {invoice.tahun})
                  </td>
                  <td className="py-2.5 text-right font-semibold tabular-nums">
                    {formatRupiah(invoice.jumlah)}
                  </td>
                </tr>
                {(invoice.denda || 0) > 0 && (
                  <tr>
                    <td className="py-2.5" style={{ color: "var(--em-bad)" }}>
                      Denda Keterlambatan
                    </td>
                    <td
                      className="py-2.5 text-right font-semibold tabular-nums"
                      style={{ color: "var(--em-bad)" }}
                    >
                      {formatRupiah(invoice.denda || 0)}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>

            <div className="flex items-baseline justify-between pt-3.5 mt-2 border-t border-dashed border-[var(--em-line-2)]">
              <span className="text-xs font-semibold text-[var(--em-muted)]">
                Total Tagihan
              </span>
              <b className="text-2xl font-bold tracking-tight text-[var(--em-ink)] tabular-nums">
                {formatRupiah(rincian.total)}
              </b>
            </div>

            {/* Status Notice */}
            {isPaid ? (
              <div
                className="mt-3 rounded-[10px] px-3 py-2.5 text-xs font-semibold flex items-center gap-2"
                style={{ background: "var(--em-good-soft)", color: "var(--em-good)" }}
              >
                <Check className="w-4 h-4 shrink-0" />
                <span>
                  Lunas {invoice.tanggalLunas ? formatDate(invoice.tanggalLunas) : ""}
                  {primaryVerified ? ` · ${labelMetode(primaryVerified.metode)}` : ""}
                </span>
              </div>
            ) : overdueDays > 0 ? (
              <div
                className="mt-3 rounded-[10px] px-3 py-2.5 text-xs font-semibold flex items-center gap-2"
                style={{ background: "var(--em-bad-soft)", color: "var(--em-bad)" }}
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Melewati jatuh tempo {overdueDays} hari · segera lakukan penagihan.</span>
              </div>
            ) : (
              <div
                className="mt-3 rounded-[10px] px-3 py-2.5 text-xs font-semibold flex items-center gap-2"
                style={{ background: "var(--em-warn-soft)", color: "var(--em-warn)" }}
              >
                <Clock className="w-4 h-4 shrink-0" />
                <span>Menunggu pembayaran sebelum {formatDate(invoice.jatuhTempo)}.</span>
              </div>
            )}
          </div>

          {/* Direct Links & Proof */}
          <div className="flex flex-wrap items-center gap-2">
            {invoice.noInvoice && (
              <Link
                href={`/invoice-tagihan?invoice=${encodeURIComponent(invoice.noInvoice)}`}
                target="_blank"
                className="em-btn em-btn-sm"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Buka Faktur Cetak</span>
              </Link>
            )}
            {primaryVerified && (
              <Link
                href={`/kwitansi/${primaryVerified.id}`}
                target="_blank"
                className="em-btn em-btn-sm"
              >
                <Receipt className="w-3.5 h-3.5" />
                <span>Kwitansi Resmi</span>
              </Link>
            )}
            {primaryVerified?.buktiBayar && (
              <button
                type="button"
                onClick={() =>
                  onOpenBukti({
                    url: primaryVerified.buktiBayar!,
                    nama: invoice.pelanggan.nama,
                    kode: invoice.pelanggan.kodePelanggan,
                    metode: primaryVerified.metode,
                    nominal: primaryVerified.jumlah,
                  })
                }
                className="em-btn em-btn-sm"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>Foto Bukti</span>
              </button>
            )}
          </div>
        </div>

        {/* Sticky Footer Actions */}
        <div className="em-drawer-foot">
          {!isPaid ? (
            <div className="flex flex-wrap items-center gap-2">
              {invoice.pelanggan.noTelepon && (
                <a
                  href={buildDirectWaLinkTagihan(invoice)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="em-btn flex-1 min-w-[110px]"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Kirim WA</span>
                </a>
              )}
              {invoice.noInvoice && (
                <button
                  type="button"
                  onClick={() => onCheckGateway(invoice.id)}
                  disabled={checkingGatewayId === invoice.id}
                  className="em-btn"
                  title="Cek Status Gateway Duitku"
                >
                  <RefreshCw
                    className={`w-4 h-4 ${checkingGatewayId === invoice.id ? "animate-spin" : ""}`}
                  />
                  <span>Gateway</span>
                </button>
              )}
              {!isPetugas && (
                <button
                  type="button"
                  onClick={() => onEditNominal(invoice)}
                  className="em-btn"
                >
                  <Pencil className="w-4 h-4" />
                  <span>Ubah</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onBayar(invoice)}
                className="em-btn em-btn-primary flex-1 min-w-[140px]"
              >
                <CreditCard className="w-4 h-4" />
                <span>Input Bayar</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              {primaryVerified && (
                <Link
                  href={`/kwitansi/${primaryVerified.id}`}
                  target="_blank"
                  className="em-btn em-btn-primary flex-1"
                >
                  <Receipt className="w-4 h-4" />
                  <span>Cetak Kwitansi Lunas</span>
                </Link>
              )}
              <button type="button" onClick={onClose} className="em-btn">
                Tutup
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
