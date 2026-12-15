"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Receipt,
  Truck,
  MessageSquareWarning,
  ShoppingBag,
  CheckCircle2,
  QrCode,
  Printer,
  LogOut,
  X,
  Plus,
} from "lucide-react";
import { formatRupiah } from "@/lib/utils";
import { DemoModeBadge } from "@/components/admin/DemoModeBadge";

export interface CustomerPortalData {
  customer: {
    id: number;
    kodePelanggan: string;
    nama: string;
    alamat: string;
    status: string;
    paketNama: string;
    estateNama: string;
  };
  bills: Array<{
    id: number;
    noInvoice: string;
    bulan: number;
    tahun: number;
    jumlah: number;
    denda: number;
    total: number;
    status: string;
    jatuhTempo: string;
  }>;
  pickups: Array<{
    id: number;
    tanggal: string;
    status: string;
    catatan: string | null;
  }>;
  schedules: Array<{ id: number; hari: string; jam: string | null; ruteNama: string }>;
  complaints: Array<{ id: number; jenis: string; deskripsi: string; status: string; tanggapan: string | null; createdAt: string }>;
  marketplace: Array<{ id: number; title: string; category: string; price: number; badge: string | null }>;
  pickupCategories: Array<{ id: number; nama: string; tarifDasar: number; satuanMuatan: string }>;
  pickupOrders: Array<{ id: number; noOrder: string; estimasiMuatan: string; estimasiBiaya: number; status: string; kategoriNama: string }>;
}

export function CustomerPortalClient({ data }: { data: CustomerPortalData }) {
  const router = useRouter();
  const [tab, setTab] = useState<"tagihan" | "angkut" | "pengaduan" | "marketplace">("tagihan");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [receiptBill, setReceiptBill] = useState<CustomerPortalData["bills"][number] | null>(null);
  const [complaintForm, setComplaintForm] = useState({ jenis: "tidak_diangkut", deskripsi: "" });
  const [pickupForm, setPickupForm] = useState({
    kategoriPickupId: data.pickupCategories[0]?.id ?? 1,
    estimasiMuatan: "",
  });

  async function submitPortalAction(payload: Record<string, unknown>, successMsg: string) {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/portal/tagihan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "Permintaan gagal diproses." });
      } else {
        setFeedback({ type: "ok", text: successMsg });
        router.refresh();
      }
    } catch {
      setFeedback({ type: "err", text: "Gagal terhubung ke portal pelanggan." });
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.replace("/login");
  }

  const openBills = data.bills.filter((b) => b.status !== "lunas");

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 pb-16 font-sans">
      <header className="bg-[#131211] text-[#f3f2f1] px-4 py-4 shadow-md">
        <div className="mx-auto max-w-4xl flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white font-black text-sm flex items-center justify-center shrink-0">
              WP
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-base font-bold truncate">Portal Pelanggan WastePay</h1>
                <DemoModeBadge />
              </div>
              <p className="text-xs text-zinc-400 truncate">
                {data.customer.kodePelanggan} · {data.customer.nama} · {data.customer.estateNama}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#363430] bg-[#201f1d] hover:bg-[#2a2825] px-3 py-2 text-xs font-semibold text-zinc-200"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Keluar</span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-6 space-y-6">
        {/* Customer Summary Hero */}
        <section className="rounded-2xl bg-gradient-to-br from-emerald-800 to-slate-900 text-white p-5 sm:p-6 shadow-lg">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <span className="inline-block rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                {data.customer.paketNama} · Status {data.customer.status}
              </span>
              <h2 className="text-xl font-extrabold">{data.customer.nama}</h2>
              <p className="text-xs text-slate-300">{data.customer.alamat}</p>
            </div>
            <div className="rounded-xl bg-white/10 px-4 py-3 text-right">
              <p className="text-[11px] text-emerald-200 uppercase font-semibold">Tagihan Belum Lunas</p>
              <p className="text-xl font-extrabold font-mono mt-0.5">
                {formatRupiah(openBills.reduce((s, b) => s + b.total, 0))}
              </p>
            </div>
          </div>
        </section>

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
        <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-zinc-800 pb-3">
          {[
            { key: "tagihan", label: "Tagihan Saya", icon: Receipt },
            { key: "angkut", label: "Jadwal & Angkut", icon: Truck },
            { key: "pengaduan", label: "Pengaduan", icon: MessageSquareWarning },
            { key: "marketplace", label: "Marketplace & Pickup", icon: ShoppingBag },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key as any)}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold min-h-10 ${
                  active
                    ? "bg-emerald-700 text-white"
                    : "bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300"
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {tab === "tagihan" && (
          <section aria-label="Tagihan saya" className="space-y-3">
            {data.bills.length === 0 && <p className="text-sm text-slate-500">Belum ada tagihan.</p>}
            {data.bills.map((bill) => (
              <article
                key={bill.id}
                className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <h3 className="font-mono text-sm font-bold">{bill.noInvoice}</h3>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        bill.status === "lunas"
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                          : bill.status === "tunggakan"
                          ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                          : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                      }`}
                    >
                      {bill.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    Periode {bill.bulan}/{bill.tahun} · Pokok {formatRupiah(bill.jumlah)} · Denda (2%/bln) {formatRupiah(bill.denda)}
                  </p>
                  <p className="font-mono text-base font-extrabold text-slate-900 dark:text-zinc-100">
                    Total: {formatRupiah(bill.total)}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {bill.status !== "lunas" ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void submitPortalAction(
                          { action: "pay_demo", tagihanId: bill.id },
                          `Simulasi pembayaran QRIS untuk ${bill.noInvoice} berhasil dicatat.`
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                    >
                      <QrCode className="w-4 h-4" />
                      <span>Bayar QRIS (Simulasi)</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setReceiptBill(bill)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-zinc-700 px-3.5 py-2 text-xs font-bold"
                    >
                      <Printer className="w-4 h-4" />
                      <span>Kwitansi</span>
                    </button>
                  )}
                </div>
              </article>
            ))}
          </section>
        )}

        {tab === "angkut" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <section className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-3">
              <h3 className="text-base font-bold">Jadwal Penjemputan Rumah</h3>
              {data.schedules.map((s) => (
                <div key={s.id} className="rounded-xl border border-slate-200 dark:border-zinc-800 p-3 flex justify-between text-xs">
                  <span className="font-bold">{s.hari} ({s.jam || "07:00"})</span>
                  <span className="text-slate-500">{s.ruteNama}</span>
                </div>
              ))}
            </section>
            <section className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-3">
              <h3 className="text-base font-bold">Riwayat Pengangkutan</h3>
              {data.pickups.map((p) => (
                <div key={p.id} className="rounded-xl border border-slate-200 dark:border-zinc-800 p-3 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-semibold">{new Date(p.tanggal).toLocaleDateString("id-ID")}</p>
                    {p.catatan && <p className="text-slate-500">{p.catatan}</p>}
                  </div>
                  <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-bold text-emerald-700 dark:text-emerald-300">{p.status}</span>
                </div>
              ))}
            </section>
          </div>
        )}

        {tab === "pengaduan" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!complaintForm.deskripsi.trim()) return;
                void submitPortalAction(
                  { action: "create_complaint", ...complaintForm },
                  "Pengaduan Anda berhasil dikirim ke pengelola (simulasi)."
                );
                setComplaintForm((prev) => ({ ...prev, deskripsi: "" }));
              }}
              className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4"
            >
              <h3 className="text-base font-bold">Kirim Pengaduan Layanan</h3>
              <label className="block text-xs font-semibold">
                Jenis Kendala
                <select
                  value={complaintForm.jenis}
                  onChange={(e) => setComplaintForm((prev) => ({ ...prev, jenis: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-slate-200 dark:border-zinc-700 bg-transparent px-3 py-2 text-sm"
                >
                  <option value="tidak_diangkut">Sampah Belum Diangkut</option>
                  <option value="sampah_menumpuk">Sampah Menumpuk</option>
                  <option value="lainnya">Lainnya</option>
                </select>
              </label>
              <label className="block text-xs font-semibold">
                Deskripsi
                <textarea
                  required
                  rows={3}
                  value={complaintForm.deskripsi}
                  onChange={(e) => setComplaintForm((prev) => ({ ...prev, deskripsi: e.target.value }))}
                  placeholder="Jelaskan lokasi atau kendala pengangkutan..."
                  className="mt-1 w-full rounded-xl border border-slate-200 dark:border-zinc-700 bg-transparent px-3 py-2 text-sm"
                />
              </label>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                <span>Kirim Pengaduan</span>
              </button>
            </form>

            <section className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-3">
              <h3 className="text-base font-bold">Status Pengaduan Saya</h3>
              {data.complaints.map((c) => (
                <article key={c.id} className="rounded-xl border border-slate-200 dark:border-zinc-800 p-3 space-y-1 text-xs">
                  <div className="flex justify-between">
                    <span className="font-bold uppercase">{c.jenis}</span>
                    <span className="rounded-full bg-amber-500/15 px-2 py-0.5 font-bold text-amber-700">{c.status}</span>
                  </div>
                  <p className="text-slate-700 dark:text-zinc-300">{c.deskripsi}</p>
                  {c.tanggapan && <p className="text-emerald-700 dark:text-emerald-400">Balasan: {c.tanggapan}</p>}
                </article>
              ))}
            </section>
          </div>
        )}

        {tab === "marketplace" && (
          <div className="space-y-6">
            <section className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4">
              <h3 className="text-base font-bold">Pesan Pickup Insidental (Puing / Ranting / Barang Besar)</h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!pickupForm.estimasiMuatan.trim()) return;
                  void submitPortalAction(
                    { action: "request_pickup", ...pickupForm },
                    "Permintaan pickup insidental berhasil dibuat (simulasi)."
                  );
                  setPickupForm((prev) => ({ ...prev, estimasiMuatan: "" }));
                }}
                className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
              >
                <label className="text-xs font-semibold">
                  Kategori
                  <select
                    value={pickupForm.kategoriPickupId}
                    onChange={(e) => setPickupForm((prev) => ({ ...prev, kategoriPickupId: Number(e.target.value) }))}
                    className="mt-1 w-full rounded-xl border border-slate-200 dark:border-zinc-700 bg-transparent px-3 py-2 text-sm"
                  >
                    {data.pickupCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.nama} ({formatRupiah(cat.tarifDasar)})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-semibold">
                  Estimasi Muatan
                  <input
                    type="text"
                    required
                    placeholder="cth: 3 karung ranting"
                    value={pickupForm.estimasiMuatan}
                    onChange={(e) => setPickupForm((prev) => ({ ...prev, estimasiMuatan: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-200 dark:border-zinc-700 bg-transparent px-3 py-2 text-sm"
                  />
                </label>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50"
                >
                  Ajukan Pickup (Simulasi)
                </button>
              </form>
              {data.pickupOrders.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
                  {data.pickupOrders.map((o) => (
                    <div key={o.id} className="rounded-xl border border-slate-200 dark:border-zinc-800 p-3 text-xs flex justify-between">
                      <div>
                        <p className="font-mono font-bold">{o.noOrder}</p>
                        <p className="text-slate-500">{o.kategoriNama} · {o.estimasiMuatan}</p>
                      </div>
                      <span className="font-bold text-emerald-700">{o.status}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="space-y-3">
              <h3 className="text-base font-bold">Katalog Marketplace Daur Ulang &amp; Kebersihan</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {data.marketplace.map((m) => (
                  <article key={m.id} className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-2">
                    <span className="inline-block rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                      {m.badge || m.category}
                    </span>
                    <h4 className="text-sm font-bold">{m.title}</h4>
                    <p className="font-mono text-base font-extrabold text-emerald-700">{formatRupiah(m.price)}</p>
                    <p className="text-[11px] text-slate-500">Tautan eksternal Shopee dinonaktifkan di mode demo.</p>
                  </article>
                ))}
              </div>
            </section>
          </div>
        )}
      </main>

      {receiptBill && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                <h3 className="text-base font-bold">Kwitansi Digital (Simulasi)</h3>
              </div>
              <button type="button" onClick={() => setReceiptBill(null)} className="p-1"><X className="w-4 h-4" /></button>
            </div>
            <dl className="space-y-2 text-xs">
              <div className="flex justify-between"><dt>No. Invoice</dt><dd className="font-mono font-bold">{receiptBill.noInvoice}</dd></div>
              <div className="flex justify-between"><dt>Pelanggan</dt><dd>{data.customer.kodePelanggan} — {data.customer.nama}</dd></div>
              <div className="flex justify-between"><dt>Total Dibayar</dt><dd className="font-mono font-bold">{formatRupiah(receiptBill.total)}</dd></div>
              <div className="flex justify-between"><dt>Status</dt><dd className="font-bold text-emerald-700">LUNAS (SIMULASI)</dd></div>
            </dl>
            <button type="button" onClick={() => setReceiptBill(null)} className="w-full rounded-xl bg-emerald-700 py-2.5 text-xs font-bold text-white">
              Tutup
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
