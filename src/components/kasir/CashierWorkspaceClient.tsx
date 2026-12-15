"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Wallet,
  Receipt,
  Search,
  CheckCircle2,
  Clock,
  Coins,
  Printer,
  X,
} from "lucide-react";
import { formatRupiah } from "@/lib/utils";

export interface CashierBillItem {
  id: number;
  pelangganId: number;
  noInvoice: string;
  bulan: number;
  tahun: number;
  jumlah: number;
  denda: number;
  total: number;
  status: string;
  hasPendingPayment: boolean;
  pelanggan: {
    kodePelanggan: string;
    nama: string;
    sumberAkuisisi: string;
  };
}

export interface CashierPaymentItem {
  id: number;
  tanggal: string;
  jumlah: number;
  metode: string;
  status: string;
  noInvoice: string;
  kodePelanggan: string;
  namaPelanggan: string;
  sumberAkuisisi: string;
  feeRate: number;
  feeWastePay: number;
  hakMitra: number;
}

export interface CashierWorkspaceData {
  estateName: string;
  bills: CashierBillItem[];
  payments: CashierPaymentItem[];
  summary: {
    unpaidCount: number;
    unpaidTotal: number;
    pendingCount: number;
    verifiedTotal: number;
    feeWastepay5: number;
    feeWastepay10: number;
    hakMitraTotal: number;
  };
}

export function CashierWorkspaceClient({ data }: { data: CashierWorkspaceData }) {
  const router = useRouter();
  const [tab, setTab] = useState<"tagihan" | "riwayat" | "komisi">("tagihan");
  const [query, setQuery] = useState("");
  const [filterStatus, setFilterStatus] = useState<"semua" | "siap_bayar" | "pending">("semua");
  const [cashInputs, setCashInputs] = useState<Record<number, string>>({});
  const [methodInputs, setMethodInputs] = useState<Record<number, string>>({});
  const [busyId, setBusyId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [receiptBill, setReceiptBill] = useState<CashierBillItem | CashierPaymentItem | null>(null);

  const filteredBills = data.bills.filter((b) => {
    const hay = `${b.noInvoice} ${b.pelanggan.kodePelanggan} ${b.pelanggan.nama}`.toLowerCase();
    const matchQ = hay.includes(query.trim().toLowerCase());
    if (!matchQ) return false;
    if (filterStatus === "siap_bayar") return !b.hasPendingPayment;
    if (filterStatus === "pending") return b.hasPendingPayment;
    return true;
  });

  async function handleRecordPayment(bill: CashierBillItem) {
    setBusyId(bill.id);
    setFeedback(null);
    const amountVal = Number(cashInputs[bill.id] ?? bill.total);
    const metode = methodInputs[bill.id] || "tunai";
    try {
      const res = await fetch("/api/pembayaran", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tagihanId: bill.id,
          pelangganId: bill.pelangganId,
          jumlah: amountVal,
          metode,
          catatan: `Penerimaan kasir estate (${metode})`,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "Gagal mencatat pembayaran." });
      } else {
        setFeedback({
          type: "ok",
          text: json.message || "Pembayaran dicatat (status pending, menunggu verifikasi Admin Mitra).",
        });
        router.refresh();
      }
    } catch {
      setFeedback({ type: "err", text: "Gagal terhubung ke server kasir." });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6 p-4 sm:p-6 pb-12 font-sans">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 mb-2">
            <Wallet className="w-3.5 h-3.5" />
            <span>Kasir Estate · {data.estateName}</span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--em-ink)]">
            Loket Kasir &amp; Penerimaan Retribusi
          </h1>
          <p className="text-xs sm:text-sm text-[var(--em-muted)] mt-1">
            Penerimaan tunai/non-tunai estate penugasan. Setoran kasir berstatus <strong>pending</strong> hingga diverifikasi oleh Admin Mitra.
          </p>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl border border-[var(--em-line)] bg-[var(--em-card)] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--em-muted)]">Tagihan Terbuka</p>
          <p className="mt-1.5 text-xl font-extrabold font-mono tabular-nums text-[var(--em-ink)]">{formatRupiah(data.summary.unpaidTotal)}</p>
          <p className="text-[11px] text-[var(--em-muted)] mt-0.5">{data.summary.unpaidCount} invoice aktif</p>
        </div>
        <div className="rounded-2xl border border-[var(--em-line)] bg-[var(--em-card)] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--em-muted)]">Menunggu Verifikasi</p>
          <p className="mt-1.5 text-xl font-extrabold font-mono tabular-nums text-amber-700 dark:text-amber-400">{data.summary.pendingCount}</p>
          <p className="text-[11px] text-[var(--em-muted)] mt-0.5">Perlu approval Admin Mitra</p>
        </div>
        <div className="rounded-2xl border border-[var(--em-line)] bg-[var(--em-card)] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--em-muted)]">Terkumpul Terverifikasi</p>
          <p className="mt-1.5 text-xl font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{formatRupiah(data.summary.verifiedTotal)}</p>
          <p className="text-[11px] text-[var(--em-muted)] mt-0.5">Bruto pembayaran lunas</p>
        </div>
        <div className="rounded-2xl border border-[var(--em-line)] bg-[var(--em-card)] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--em-muted)]">Hak Bersih Mitra (95%/90%)</p>
          <p className="mt-1.5 text-xl font-extrabold font-mono tabular-nums text-sky-700 dark:text-sky-400">{formatRupiah(data.summary.hakMitraTotal)}</p>
          <p className="text-[11px] text-[var(--em-muted)] mt-0.5">
            Fee 5%: {formatRupiah(data.summary.feeWastepay5)} · 10%: {formatRupiah(data.summary.feeWastepay10)}
          </p>
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.type === "err" ? "alert" : "status"}
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            feedback.type === "err"
              ? "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
              : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[var(--em-line)] pb-3">
        <button
          type="button"
          onClick={() => setTab("tagihan")}
          className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold min-h-10 ${
            tab === "tagihan"
              ? "bg-emerald-700 text-white"
              : "bg-[var(--em-card-2)] text-[var(--em-ink-2)] border border-[var(--em-line)]"
          }`}
        >
          <Receipt className="w-4 h-4" />
          <span>Tagihan Estate ({data.bills.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setTab("riwayat")}
          className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold min-h-10 ${
            tab === "riwayat"
              ? "bg-emerald-700 text-white"
              : "bg-[var(--em-card-2)] text-[var(--em-ink-2)] border border-[var(--em-line)]"
          }`}
        >
          <Clock className="w-4 h-4" />
          <span>Riwayat &amp; Rekonsiliasi ({data.payments.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setTab("komisi")}
          className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold min-h-10 ${
            tab === "komisi"
              ? "bg-emerald-700 text-white"
              : "bg-[var(--em-card-2)] text-[var(--em-ink-2)] border border-[var(--em-line)]"
          }`}
        >
          <Coins className="w-4 h-4" />
          <span>Komisi 5% &amp; 10%</span>
        </button>
      </div>

      {tab === "tagihan" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-[var(--em-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari no. invoice, kode warga, atau nama..."
                className="w-full rounded-xl border border-[var(--em-line)] bg-[var(--em-card)] pl-9 pr-3 py-2.5 text-sm text-[var(--em-ink)] outline-none focus:border-emerald-600"
              />
            </div>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as any)}
              className="rounded-xl border border-[var(--em-line)] bg-[var(--em-card)] px-3 py-2.5 text-sm text-[var(--em-ink)]"
            >
              <option value="semua">Semua Tagihan Aktif</option>
              <option value="siap_bayar">Siap Catat Pembayaran</option>
              <option value="pending">Menunggu Verifikasi Admin</option>
            </select>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            {filteredBills.map((bill) => (
              <article key={bill.id} className="rounded-2xl border border-[var(--em-line)] bg-[var(--em-card)] p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">
                        {bill.pelanggan.kodePelanggan}
                      </span>
                      <h2 className="text-sm font-bold text-[var(--em-ink)]">{bill.pelanggan.nama}</h2>
                    </div>
                    <p className="text-xs text-[var(--em-muted)] mt-0.5">
                      {bill.noInvoice} · Periode {bill.bulan}/{bill.tahun}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      bill.hasPendingPayment
                        ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                        : bill.status === "tunggakan"
                        ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                        : "bg-sky-500/15 text-sky-700 dark:text-sky-300"
                    }`}
                  >
                    {bill.hasPendingPayment ? "Pending Verifikasi" : bill.status}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--em-card-2)] border border-[var(--em-line)] px-3 py-2 text-xs">
                  <span>Pokok: <strong>{formatRupiah(bill.jumlah)}</strong></span>
                  <span>Denda (2%/bln): <strong>{formatRupiah(bill.denda)}</strong></span>
                  <span className="font-mono font-extrabold text-[var(--em-ink)]">Total: {formatRupiah(bill.total)}</span>
                </div>

                {bill.hasPendingPayment ? (
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-xs text-amber-700 dark:text-amber-300 font-medium">
                      Pembayaran telah dicatat, menunggu verifikasi Admin Mitra.
                    </span>
                    <button
                      type="button"
                      onClick={() => setReceiptBill(bill)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--em-line)] px-2.5 py-1.5 text-xs font-semibold text-[var(--em-ink)]"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Kwitansi</span>
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-end gap-2 pt-1">
                    <label className="flex flex-col text-[11px] font-semibold text-[var(--em-muted)]">
                      Nominal (Rp)
                      <input
                        type="number"
                        min={bill.total}
                        value={cashInputs[bill.id] ?? String(bill.total)}
                        onChange={(e) => setCashInputs((prev) => ({ ...prev, [bill.id]: e.target.value }))}
                        className="mt-1 w-32 rounded-lg border border-[var(--em-line)] bg-[var(--em-card-2)] px-2.5 py-1.5 text-xs font-mono text-[var(--em-ink)]"
                      />
                    </label>
                    <label className="flex flex-col text-[11px] font-semibold text-[var(--em-muted)]">
                      Metode
                      <select
                        value={methodInputs[bill.id] ?? "tunai"}
                        onChange={(e) => setMethodInputs((prev) => ({ ...prev, [bill.id]: e.target.value }))}
                        className="mt-1 rounded-lg border border-[var(--em-line)] bg-[var(--em-card-2)] px-2.5 py-1.5 text-xs text-[var(--em-ink)]"
                      >
                        <option value="tunai">Tunai Kasir</option>
                        <option value="qris">QRIS (Simulasi)</option>
                        <option value="transfer">Transfer Bank (Simulasi)</option>
                      </select>
                    </label>
                    <button
                      type="button"
                      disabled={busyId === bill.id}
                      onClick={() => void handleRecordPayment(bill)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{busyId === bill.id ? "Menyimpan..." : "Catat Pembayaran"}</span>
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
        </div>
      )}

      {tab === "riwayat" && (
        <div className="rounded-2xl border border-[var(--em-line)] bg-[var(--em-card)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--em-well)] text-[var(--em-muted)] uppercase">
                <tr>
                  <th className="px-4 py-3">Invoice</th>
                  <th className="px-4 py-3">Warga</th>
                  <th className="px-4 py-3">Metode</th>
                  <th className="px-4 py-3">Nominal</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Kwitansi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--em-line)]">
                {data.payments.map((p) => (
                  <tr key={p.id} className="hover:bg-[var(--em-card-2)]">
                    <td className="px-4 py-3 font-mono font-bold text-[var(--em-ink)]">{p.noInvoice}</td>
                    <td className="px-4 py-3">
                      <span className="font-semibold text-[var(--em-ink)]">{p.namaPelanggan}</span>
                      <span className="block text-[11px] text-[var(--em-muted)]">{p.kodePelanggan}</span>
                    </td>
                    <td className="px-4 py-3 uppercase">{p.metode}</td>
                    <td className="px-4 py-3 font-mono font-bold">{formatRupiah(p.jumlah)}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                        p.status === "terverifikasi" ? "bg-emerald-500/15 text-emerald-700" :
                        p.status === "pending" ? "bg-amber-500/15 text-amber-700" :
                        "bg-rose-500/15 text-rose-700"
                      }`}>
                        {p.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => setReceiptBill(p)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--em-line)] px-2.5 py-1 text-[11px] font-semibold"
                      >
                        <Printer className="w-3 h-3" />
                        <span>Lihat</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "komisi" && (
        <div className="rounded-2xl border border-[var(--em-line)] bg-[var(--em-card)] p-5 space-y-4">
          <h2 className="text-base font-bold text-[var(--em-ink)]">Rincian Komisi 5% (Mitra) &amp; 10% (WastePay) — Estate {data.estateName}</h2>
          <p className="text-xs text-[var(--em-muted)]">
            Setiap transaksi terverifikasi memisahkan fee platform berdasarkan sumber akuisisi pelanggan: 5% untuk konsumen bawaan mitra (hak mitra 95%) dan 10% untuk pelanggan dari WastePay (hak mitra 90%).
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-xl border border-[var(--em-line)] bg-[var(--em-card-2)] p-4">
              <p className="text-xs text-[var(--em-muted)]">Komisi Mitra (5%)</p>
              <p className="text-lg font-extrabold font-mono text-amber-700 dark:text-amber-400 mt-1">{formatRupiah(data.summary.feeWastepay5)}</p>
            </div>
            <div className="rounded-xl border border-[var(--em-line)] bg-[var(--em-card-2)] p-4">
              <p className="text-xs text-[var(--em-muted)]">Komisi WastePay (10%)</p>
              <p className="text-lg font-extrabold font-mono text-amber-700 dark:text-amber-400 mt-1">{formatRupiah(data.summary.feeWastepay10)}</p>
            </div>
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
              <p className="text-xs text-emerald-700 dark:text-emerald-300 font-bold">Total Hak Bersih Mitra</p>
              <p className="text-lg font-extrabold font-mono text-emerald-700 dark:text-emerald-300 mt-1">{formatRupiah(data.summary.hakMitraTotal)}</p>
            </div>
          </div>
        </div>
      )}

      {/* Receipt Preview Modal */}
      {receiptBill && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Pratinjau Kwitansi">
          <div className="w-full max-w-md rounded-2xl bg-[var(--em-card)] border border-[var(--em-line)] p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--em-line)] pb-3">
              <div>
                <h3 className="text-base font-bold text-[var(--em-ink)]">Kwitansi Retribusi (Simulasi)</h3>
                <p className="text-[11px] text-[var(--em-muted)]">{data.estateName}</p>
              </div>
              <button type="button" onClick={() => setReceiptBill(null)} className="p-1 rounded-lg hover:bg-[var(--em-well)]" aria-label="Tutup">
                <X className="w-4 h-4" />
              </button>
            </div>
            {"pelanggan" in receiptBill ? (
              <dl className="space-y-2 text-xs">
                <div className="flex justify-between"><dt className="text-[var(--em-muted)]">No. Invoice</dt><dd className="font-mono font-bold">{receiptBill.noInvoice}</dd></div>
                <div className="flex justify-between"><dt className="text-[var(--em-muted)]">Pelanggan</dt><dd className="font-semibold">{receiptBill.pelanggan.kodePelanggan} — {receiptBill.pelanggan.nama}</dd></div>
                <div className="flex justify-between"><dt className="text-[var(--em-muted)]">Total</dt><dd className="font-mono font-bold">{formatRupiah(receiptBill.total)}</dd></div>
                <div className="flex justify-between"><dt className="text-[var(--em-muted)]">Status</dt><dd className="font-bold">Pending Verifikasi Admin</dd></div>
              </dl>
            ) : (
              <dl className="space-y-2 text-xs">
                <div className="flex justify-between"><dt className="text-[var(--em-muted)]">No. Invoice</dt><dd className="font-mono font-bold">{receiptBill.noInvoice}</dd></div>
                <div className="flex justify-between"><dt className="text-[var(--em-muted)]">Pelanggan</dt><dd className="font-semibold">{receiptBill.kodePelanggan} — {receiptBill.namaPelanggan}</dd></div>
                <div className="flex justify-between"><dt className="text-[var(--em-muted)]">Metode</dt><dd className="uppercase">{receiptBill.metode}</dd></div>
                <div className="flex justify-between"><dt className="text-[var(--em-muted)]">Nominal</dt><dd className="font-mono font-bold">{formatRupiah(receiptBill.jumlah)}</dd></div>
                <div className="flex justify-between"><dt className="text-[var(--em-muted)]">Status</dt><dd className="font-bold">{receiptBill.status}</dd></div>
              </dl>
            )}
            <button
              type="button"
              onClick={() => setReceiptBill(null)}
              className="w-full rounded-xl bg-emerald-700 hover:bg-emerald-800 py-2.5 text-xs font-bold text-white"
            >
              Tutup Pratinjau
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
