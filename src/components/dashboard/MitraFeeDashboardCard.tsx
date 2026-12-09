import Link from "next/link";
import { Calculator, Coins, ArrowUpRight, ArrowDownLeft, Users, ShieldCheck } from "lucide-react";
import { formatRupiah } from "@/lib/utils";
import type { MitraFeeSummary } from "@/lib/fee-dashboard";

export function MitraFeeDashboardCard({
  fee,
  mitraName,
}: {
  fee: MitraFeeSummary;
  mitraName: string;
}) {
  const netPositif = fee.netEstimasiSettlement >= 0;

  return (
    <section
      aria-labelledby="mitra-fee-heading"
      className="rounded-2xl border border-[var(--em-line)] bg-[var(--em-card)] overflow-hidden shadow-sm"
    >
      {/* Header */}
      <div className="px-5 py-4 border-b border-[var(--em-line)] bg-[var(--em-well)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Calculator size={18} strokeWidth={2} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2
                id="mitra-fee-heading"
                className="text-sm font-bold text-[var(--em-ink)] tracking-tight"
              >
                Perhitungan Fee &amp; Bagi Hasil — {fee.bulanLabel}
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                Biaya Bulanan Rp 0
              </span>
            </div>
            <p className="text-xs text-[var(--em-muted)] mt-0.5 truncate">
              Skema WastePay ({mitraName}): <strong>5%</strong> konsumen mitra ·{" "}
              <strong>10%</strong> pelanggan dari WastePay
            </p>
          </div>
        </div>

        <Link
          href="/laporan"
          className="text-xs font-bold text-[var(--em-accent-text)] hover:underline shrink-0"
        >
          Laporan Keuangan →
        </Link>
      </div>

      <div className="p-5 space-y-5">
        {/* 4 Ringkasan Utama */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="p-3.5 rounded-xl bg-[var(--em-card-2)] border border-[var(--em-line)]">
            <p className="text-[11px] font-semibold text-[var(--em-muted)] uppercase tracking-wider">
              Tagihan Lunas (Bruto)
            </p>
            <p className="text-lg font-extrabold font-mono tabular-nums text-[var(--em-ink)] mt-1">
              {formatRupiah(fee.totalGross)}
            </p>
            <p className="text-[11px] text-[var(--em-muted)] mt-0.5">
              {fee.tierMitra.txCount + fee.tierWastepay.txCount} transaksi terverifikasi
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-[var(--em-card-2)] border border-[var(--em-line)]">
            <p className="text-[11px] font-semibold text-[var(--em-muted)] uppercase tracking-wider">
              Total Fee WastePay (5% &amp; 10%)
            </p>
            <p className="text-lg font-extrabold font-mono tabular-nums text-amber-700 dark:text-amber-400 mt-1">
              -{formatRupiah(fee.totalFeeWastePay)}
            </p>
            <p className="text-[11px] text-[var(--em-muted)] mt-0.5">
              {formatRupiah(fee.tierMitra.feeWastePay)} (5%) + {formatRupiah(fee.tierWastepay.feeWastePay)} (10%)
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25">
            <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 uppercase tracking-wider">
              Hak Bersih Mitra (95% &amp; 90%)
            </p>
            <p className="text-lg font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-300 mt-1">
              {formatRupiah(fee.totalHakMitra)}
            </p>
            <p className="text-[11px] text-emerald-700/80 dark:text-emerald-300/80 mt-0.5">
              Biaya langganan bulanan: Rp 0
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-[var(--em-card-2)] border border-[var(--em-line)]">
            <p className="text-[11px] font-semibold text-[var(--em-muted)] uppercase tracking-wider">
              {netPositif ? "Saldo Pool Siap Cair" : "Komisi Tunai Terutang"}
            </p>
            <p
              className={`text-lg font-extrabold font-mono tabular-nums mt-1 ${
                netPositif
                  ? "text-sky-700 dark:text-sky-400"
                  : "text-rose-700 dark:text-rose-400"
              }`}
            >
              {netPositif
                ? formatRupiah(fee.netEstimasiSettlement)
                : formatRupiah(Math.abs(fee.netEstimasiSettlement))}
            </p>
            <p className="text-[11px] text-[var(--em-muted)] mt-0.5">
              {netPositif
                ? "Net setelah potong komisi tunai"
                : "Setor komisi ke WastePay akhir periode"}
            </p>
          </div>
        </div>

        {/* Rincian 2 Jalur Konsumen */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Konsumen Bawaan Mitra (5%) */}
          <div className="rounded-xl border border-[var(--em-line)] p-4 bg-[var(--em-card-2)] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users size={15} className="text-emerald-700 dark:text-emerald-400" />
                <span className="text-xs font-bold text-[var(--em-ink)]">
                  Konsumen Bawaan Mitra ({fee.mitraCustomerCount.toLocaleString("id-ID")} warga)
                </span>
              </div>
              <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                Fee 5% · Mitra 95%
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs pt-1 border-t border-[var(--em-line)]">
              <div>
                <span className="text-[11px] text-[var(--em-muted)] block">Bruto ({fee.tierMitra.txCount} tx)</span>
                <span className="font-mono font-bold text-[var(--em-ink)]">
                  {formatRupiah(fee.tierMitra.grossTarif)}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-[var(--em-muted)] block">Fee 5%</span>
                <span className="font-mono font-bold text-amber-700 dark:text-amber-400">
                  -{formatRupiah(fee.tierMitra.feeWastePay)}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-[var(--em-muted)] block">Hak Mitra 95%</span>
                <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                  {formatRupiah(fee.tierMitra.hakMitra)}
                </span>
              </div>
            </div>
          </div>

          {/* Pelanggan dari WastePay (10%) */}
          <div className="rounded-xl border border-[var(--em-line)] p-4 bg-[var(--em-card-2)] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Coins size={15} className="text-sky-600 dark:text-sky-400" />
                <span className="text-xs font-bold text-[var(--em-ink)]">
                  Pelanggan dari WastePay ({fee.wastepayCustomerCount.toLocaleString("id-ID")} warga)
                </span>
              </div>
              <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-sky-500/15 text-sky-700 dark:text-sky-300">
                Fee 10% · Mitra 90%
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs pt-1 border-t border-[var(--em-line)]">
              <div>
                <span className="text-[11px] text-[var(--em-muted)] block">Bruto ({fee.tierWastepay.txCount} tx)</span>
                <span className="font-mono font-bold text-[var(--em-ink)]">
                  {formatRupiah(fee.tierWastepay.grossTarif)}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-[var(--em-muted)] block">Fee 10%</span>
                <span className="font-mono font-bold text-amber-700 dark:text-amber-400">
                  -{formatRupiah(fee.tierWastepay.feeWastePay)}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-[var(--em-muted)] block">Hak Mitra 90%</span>
                <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                  {formatRupiah(fee.tierWastepay.hakMitra)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Rekonsiliasi Digital vs Tunai */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-[var(--em-well)] border border-[var(--em-line)] text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5 text-[var(--em-ink)]">
              <ArrowUpRight size={14} className="text-emerald-700 dark:text-emerald-400" />
              Masuk Digital (QRIS/VA): <strong>{formatRupiah(fee.digitalPoolGross)}</strong>{" "}
              <span className="text-[var(--em-muted)]">(Hak bersih: {formatRupiah(fee.digitalHakMitra)})</span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-[var(--em-ink)]">
              <ArrowDownLeft size={14} className="text-amber-700 dark:text-amber-400" />
              Tunai di Mitra: <strong>{formatRupiah(fee.tunaiGross)}</strong>{" "}
              <span className="text-[var(--em-muted)]">(Komisi WastePay: {formatRupiah(fee.tunaiFeeWastePay)})</span>
            </span>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] text-[var(--em-muted)]">
            <ShieldCheck size={13} className="text-emerald-700 dark:text-emerald-400" />
            Terisolasi khusus data mitra Anda
          </span>
        </div>
      </div>
    </section>
  );
}
