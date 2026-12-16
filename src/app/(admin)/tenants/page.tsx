"use client";

import React, { useState, useEffect, useRef, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import {
  Building2,
  Database,
  Globe,
  Plus,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  RefreshCw,
  Search,
  Server,
  Layers,
  Sparkles,
  Link as LinkIcon,
  Settings,
  Phone,
  CreditCard,
  MessageCircle,
  Percent,
  Save,
  Loader2,
  DollarSign,
  Wallet,
  Copy,
  Wifi,
  Check,
  Trash2,
  AlertTriangle,
  Sliders,
} from "lucide-react";
import {
  type TenantListItem,
  parseTenantListApiResponse,
  formatTenantTypeLabel,
  getTenantStatusMeta,
  getTenantInitials,
  toSafeUserErrorMessage,
  normalizeTextField,
} from "@/lib/tenant/contract";

type TenantItem = TenantListItem;

function TenantsContent() {
  const searchParams = useSearchParams();
  const [tenants, setTenants] = useState<TenantItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [form, setForm] = useState({
    slug: "",
    namaMitra: "",
    penanggungJawab: "",
    noTelepon: "",
    email: "",
    alamat: "",
    kota: "Kota Depok",
    kecamatanUtama: "Cilodong",
    tipePengelola: "tps3r",
    paketLangganan: "kemitraan_depok",
    domainSetupFee: 0,
    setupFeePaid: true,
    platformFeeNominal: 0,
    platformFeeRate: 10,
    customDomain: "",
    dbConnectionString: "",
  });

  const [kecamatanSlots, setKecamatanSlots] = useState<
    Array<{
      kecamatan: string;
      occupiedSlots: number;
      maxMitra: number;
      remainingSlots: number;
      waitlistCount: number;
      status: string;
      mitras: Array<{ id: string; namaMitra: string; status: string }>;
    }>
  >([]);
  const [allocatingSlot, setAllocatingSlot] = useState(false);
  const [slotForm, setSlotForm] = useState({ tenantId: "", kecamatan: "Cilodong", kelurahanFokus: "" });

  // State Pengaturan WhatsApp (2 Nomor Mitra) & Payment Gateway / Komisi / Fitur
  const [selectedTenantForConfig, setSelectedTenantForConfig] = useState<TenantItem | null>(null);
  const [activeConfigTab, setActiveConfigTab] = useState<"wa" | "payment" | "features">("wa");
  const [selectedFeatures, setSelectedFeatures] = useState<string[]>([]);
  const [configLoading, setConfigLoading] = useState(false);
  const [configSaving, setConfigSaving] = useState(false);

  const [waConfig, setWaConfig] = useState({
    gatewayMode: "dedicated_mitra",
    provider: "fonnte",
    waNumber1: "",
    waApiKey1: "",
    waLabel1: "Nomor Utama (Bot & Tagihan)",
    waNumber2: "",
    waApiKey2: "",
    waLabel2: "Nomor CS & Pengaduan",
    adminPhone: "",
    ownerPhone: "",
    waGroupTagihan: "",
    waGroupPengaduan: "",
    blastDelayMs: 1500,
    autoSendEnabled: true,
  });

  const [quotaUsage, setQuotaUsage] = useState({
    kuotaBulanan: 1000,
    kuotaTopup: 0,
    pesanTerkirim: 0,
    biayaPerPesanOverage: 150,
  });

  const [paymentConfig, setPaymentConfig] = useState({
    gatewayMode: "centralized_pool",
    merchantCode: "",
    apiKey: "",
    feeBearerPolicy: "hybrid",
    adminFeeQris: 1500,
    adminFeeVa: 3500,
    adminFeeEwallet: 2000,
    platformFeeNominal: 0,
    platformFeeRate: 10,
    bankName: "BCA",
    bankAccountNumber: "",
    bankAccountHolder: "",
    payoutSchedule: "weekly",
  });

  const [fonnteCheck, setFonnteCheck] = useState<{
    loading: boolean;
    data: any;
    error: string | null;
  }>({ loading: false, data: null, error: null });
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  // State Hapus Tenant
  const [deleteModal, setDeleteModal] = useState<{
    open: boolean;
    tenant: TenantItem | null;
    confirmInput: string;
    loading: boolean;
  }>({
    open: false,
    tenant: null,
    confirmInput: "",
    loading: false,
  });

  const handleOpenDelete = (t: TenantItem) => {
    setDeleteModal({
      open: true,
      tenant: t,
      confirmInput: "",
      loading: false,
    });
  };

  const handleDeleteTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteModal.tenant) return;
    if (deleteModal.confirmInput !== deleteModal.tenant.slug) {
      setMsg({ type: "error", text: `Nama slug konfirmasi harus tepat: ${deleteModal.tenant.slug}` });
      return;
    }

    setDeleteModal((prev) => ({ ...prev, loading: true }));
    try {
      const res = await fetch(`/api/core/tenants/${deleteModal.tenant.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal menghapus tenant.");
      }
      setMsg({ type: "success", text: data.message });
      setDeleteModal({ open: false, tenant: null, confirmInput: "", loading: false });
      fetchTenants();
    } catch (err: unknown) {
      setMsg({ type: "error", text: toSafeUserErrorMessage(err, "Gagal menghapus mitra.") });
      setDeleteModal((prev) => ({ ...prev, loading: false }));
    }
  };

  const handleOpenSettings = async (tenant: TenantItem) => {
    setSelectedTenantForConfig(tenant);
    setFonnteCheck({ loading: false, data: null, error: null });
    setCopiedWebhook(false);
    setConfigLoading(true);
    setActiveConfigTab("wa");
    try {
      const res = await fetch(`/api/core/tenants/${tenant.id}/settings`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setMsg({
          type: "error",
          text: toSafeUserErrorMessage(data?.error, "Pengaturan mitra gagal dimuat."),
        });
        setSelectedTenantForConfig(null);
        return;
      }
      if (data.waConfig) setWaConfig(data.waConfig);
      if (data.quotaUsage) setQuotaUsage(data.quotaUsage);
      if (data.paymentConfig) setPaymentConfig(data.paymentConfig);
      if (data.fiturAktif) {
        try {
          const parsed = typeof data.fiturAktif === "string" ? JSON.parse(data.fiturAktif) : data.fiturAktif;
          if (Array.isArray(parsed)) {
            setSelectedFeatures(parsed.filter((k): k is string => typeof k === "string"));
          } else if (parsed && typeof parsed === "object") {
            setSelectedFeatures(
              Object.entries(parsed as Record<string, unknown>)
                .filter(([, enabled]) => Boolean(enabled))
                .map(([key]) => key)
            );
          } else {
            setSelectedFeatures([]);
          }
        } catch {
          setSelectedFeatures([]);
        }
      } else {
        setSelectedFeatures(["marketplace", "artikel", "ai_command", "pickup_incidental", "sticker", "transit_tpa", "chat_internal", "absensi_klaim"]);
      }
    } catch (e) {
      console.error("Gagal load config tenant:", e);
      setMsg({ type: "error", text: "Gagal memuat detail konfigurasi mitra." });
      setSelectedTenantForConfig(null);
    } finally {
      setConfigLoading(false);
    }
  };

  const handleCheckFonnte = async (deviceIndex: 1 | 2 = 1) => {
    if (!selectedTenantForConfig) return;
    setFonnteCheck({ loading: true, data: null, error: null });
    try {
      const res = await fetch(`/api/core/tenants/${selectedTenantForConfig.id}/check-wa-device`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deviceIndex,
          apiKey: deviceIndex === 1 ? waConfig.waApiKey1 : waConfig.waApiKey2,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setFonnteCheck({ loading: false, data, error: null });
        if (data.quotaTotal && data.messagesUsed !== undefined) {
          setQuotaUsage((prev) => ({
            ...prev,
            pesanTerkirim: data.messagesUsed,
          }));
        }
      } else {
        setFonnteCheck({
          loading: false,
          data: null,
          error: data.reason || data.error || "Gagal menghubungi API Fonnte.",
        });
      }
    } catch (err: unknown) {
      setFonnteCheck({
        loading: false,
        data: null,
        error: toSafeUserErrorMessage(err, "Gagal memeriksa perangkat WhatsApp."),
      });
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTenantForConfig) return;
    setConfigSaving(true);
    try {
      const res = await fetch(`/api/core/tenants/${selectedTenantForConfig.id}/settings`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          waConfig,
          quotaUsage,
          paymentConfig,
          fiturAktif: selectedFeatures,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setMsg({ type: "success", text: data.message || "Pengaturan berhasil disimpan!" });
        setSelectedTenantForConfig(null);
      } else {
        setMsg({ type: "error", text: data.error || "Gagal menyimpan pengaturan." });
      }
    } catch (e: unknown) {
      setMsg({ type: "error", text: toSafeUserErrorMessage(e, "Gagal menyimpan pengaturan.") });
    } finally {
      setConfigSaving(false);
    }
  };

  const fetchTenants = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [res, qRes] = await Promise.all([
        fetch("/api/core/tenants"),
        fetch("/api/core/kecamatan-quota").catch(() => null),
      ]);

      const rawText = await res.text();
      let payload: unknown = null;
      if (rawText) {
        try {
          payload = JSON.parse(rawText);
        } catch {
          payload = null;
        }
      }

      if (!res.ok) {
        const errPayload =
          payload && typeof payload === "object"
            ? (payload as Record<string, unknown>).error
            : null;
        setTenants([]);
        setLoadError(
          toSafeUserErrorMessage(
            errPayload,
            "Daftar mitra belum dapat dimuat saat ini. Silakan coba lagi."
          )
        );
        return;
      }

      const parsed = parseTenantListApiResponse(payload);
      if (!parsed.ok) {
        setTenants([]);
        setLoadError(toSafeUserErrorMessage(parsed.error, "Format data mitra dari server tidak valid."));
        return;
      }

      setTenants(parsed.tenants);
      const firstMitra = parsed.tenants.find((t) => t.slug !== "o2w-core");
      if (firstMitra && !slotForm.tenantId) {
        setSlotForm((prev) => ({ ...prev, tenantId: firstMitra.id }));
      }

      if (qRes && qRes.ok) {
        const qData = await qRes.json().catch(() => null);
        if (qData && qData.success && Array.isArray(qData.summaries)) {
          setKecamatanSlots(qData.summaries);
        }
      }
    } catch (err) {
      console.error("Gagal memuat tenant:", err);
      setTenants([]);
      setLoadError("Tidak dapat terhubung ke server untuk memuat daftar mitra.");
    } finally {
      setLoading(false);
    }
  };

  const handleAssignKecamatan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!slotForm.tenantId || !slotForm.kecamatan) return;
    setAllocatingSlot(true);
    setMsg(null);
    try {
      const res = await fetch("/api/core/kecamatan-quota", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(slotForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menetapkan slot kecamatan.");
      setMsg({
        type: "success",
        text:
          data.allocation?.status === "WAITLIST"
            ? `Slot Kec. ${slotForm.kecamatan} penuh (5/5) — mitra ditempatkan di antrean WAITLIST.`
            : `Berhasil mengalokasikan mitra ke Kec. ${slotForm.kecamatan} (${data.allocation?.occupied}/${data.allocation?.maxMitra} slot terisi).`,
      });
      fetchTenants();
    } catch (err: any) {
      setMsg({ type: "error", text: err.message || "Gagal mengalokasikan slot." });
    } finally {
      setAllocatingSlot(false);
    }
  };

  useEffect(() => {
    fetchTenants();
  }, []);

  const handledQueryRef = useRef<string | null>(null);

  // Tangkap query param dari Core Dashboard / Subscriptions / CRM Prospek
  useEffect(() => {
    if (!searchParams) return;
    const action = searchParams.get("action");
    const onboardId = searchParams.get("onboard");
    const editId = searchParams.get("edit");
    const queryKey = `${action || ""}:${onboardId || ""}:${editId || ""}:${tenants.length}`;
    if (handledQueryRef.current === queryKey) return;

    if (action === "create" || onboardId) {
      handledQueryRef.current = queryKey;
      const namaMitra = searchParams.get("namaMitra") || searchParams.get("name") || "";
      const penanggungJawab = searchParams.get("penanggungJawab") || "";
      const noTelepon = searchParams.get("noTelepon") || "";
      const email = searchParams.get("email") || "";
      const kota = searchParams.get("kota") || "";
      const slugAuto = namaMitra
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "-")
        .replace(/-+/g, "-")
        .replace(/^-|-$/g, "");

      setForm((prev) => ({
        ...prev,
        namaMitra,
        penanggungJawab,
        noTelepon,
        email,
        kota,
        slug: slugAuto,
      }));
      setShowModal(true);
      return;
    }

    if (editId && tenants.length > 0) {
      const target = tenants.find((t) => t.id === editId || t.slug === editId);
      if (target) {
        handledQueryRef.current = queryKey;
        handleOpenSettings(target);
      }
    }
  }, [searchParams, tenants]);

  const handleCreateTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setMsg(null);

    try {
      const res = await fetch("/api/core/tenants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal membuat tenant baru.");
      }

      setMsg({ type: "success", text: data.message });
      setShowModal(false);
      setForm({
        slug: "",
        namaMitra: "",
        penanggungJawab: "",
        noTelepon: "",
        email: "",
        alamat: "",
        kota: "Kota Depok",
        kecamatanUtama: "Cilodong",
        tipePengelola: "tps3r",
        paketLangganan: "kemitraan_depok",
        domainSetupFee: 0,
        setupFeePaid: true,
        platformFeeNominal: 0,
        platformFeeRate: 10,
        customDomain: "",
        dbConnectionString: "",
      });
      fetchTenants();
    } catch (err: unknown) {
      setMsg({
        type: "error",
        text: toSafeUserErrorMessage(err, "Terjadi gangguan saat mendaftarkan mitra baru."),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const searchLower = search.trim().toLowerCase();
  const filtered = tenants.filter((t) => {
    if (!searchLower) return true;
    const nama = normalizeTextField(t.namaMitra).toLowerCase();
    const slug = normalizeTextField(t.slug).toLowerCase();
    const domain = normalizeTextField(t.primaryDomain).toLowerCase();
    const tipeLabel = formatTenantTypeLabel(t.tipe).toLowerCase();
    return (
      nama.includes(searchLower) ||
      slug.includes(searchLower) ||
      domain.includes(searchLower) ||
      tipeLabel.includes(searchLower)
    );
  });

  return (
    <div className="space-y-6 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-xs font-semibold mb-2 border border-emerald-500/20">
            <Sparkles className="w-3.5 h-3.5" />
            WastePay Platform Pusat Depok
          </div>
          <h1 className="text-2xl font-black text-slate-800 dark:text-white tracking-tight">
            Manajemen Mitra &amp; Kuota Kecamatan Depok
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Kelola mitra pengelola sampah Depok (min 1 – maks 5 mitra/kecamatan · Rp 0/bln · 10% WastePay / 5% Mitra).
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={fetchTenants}
            className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            title="Muat Ulang"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
          <button
            onClick={() => setShowModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-sm shadow-md shadow-sky-600/20 transition-all"
          >
            <Plus className="w-4 h-4" />
            Tambah Mitra Baru
          </button>
        </div>
      </div>

      {msg && (
        <div
          className={`p-4 rounded-xl text-sm flex items-center justify-between ${
            msg.type === "success"
              ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
              : "bg-rose-50 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200 dark:border-rose-800"
          }`}
        >
          <span>{msg.text}</span>
          <button onClick={() => setMsg(null)} className="font-bold text-xs">
            ✕
          </button>
        </div>
      )}

      {/* Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-sky-500/10 text-sky-500 flex items-center justify-center shrink-0">
            <Building2 className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Total Mitra Terdaftar
            </p>
            <h2 className="text-2xl font-black text-slate-800 dark:text-white mt-0.5">{tenants.length}</h2>
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0">
            <Database className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Database Dedicated (Terisolasi)
            </p>
            <h2 className="text-2xl font-black text-slate-800 dark:text-white mt-0.5">
              {tenants.filter((t) => t.dbType === "dedicated_db").length}
            </h2>
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-purple-500/10 text-purple-500 flex items-center justify-center shrink-0">
            <Globe className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Custom Domains Aktif
            </p>
            <h2 className="text-2xl font-black text-slate-800 dark:text-white mt-0.5">
              {tenants.filter((t) => {
                const domain = normalizeTextField(t.primaryDomain).toLowerCase();
                return domain.length > 0 && !domain.includes(".vercel.app");
              }).length}
            </h2>
          </div>
        </div>
      </div>

      {/* Kuota 11 Kecamatan Kota Depok (Min 1 - Maks 5 Mitra/Kecamatan) */}
      {kecamatanSlots.length > 0 && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Alokasi Kuota 11 Kecamatan Kota Depok (Min 1 – Maks 5 Mitra)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Blank Spot = belum ada mitra (prioritas isi) · Terbuka = 1–4 slot · Penuh = 5/5 (antre Waitlist)
              </p>
            </div>
            <form onSubmit={handleAssignKecamatan} className="flex flex-wrap items-center gap-2">
              <select
                value={slotForm.tenantId}
                onChange={(e) => setSlotForm({ ...slotForm, tenantId: e.target.value })}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-800 dark:text-white"
              >
                <option value="">-- Pilih Mitra --</option>
                {tenants
                  .filter((t) => t.slug !== "o2w-core")
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.namaMitra}
                    </option>
                  ))}
              </select>
              <select
                value={slotForm.kecamatan}
                onChange={(e) => setSlotForm({ ...slotForm, kecamatan: e.target.value })}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-800 dark:text-white"
              >
                {kecamatanSlots.map((k) => (
                  <option key={k.kecamatan} value={k.kecamatan}>
                    Kec. {k.kecamatan} ({k.occupiedSlots}/{k.maxMitra})
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={slotForm.kelurahanFokus}
                onChange={(e) => setSlotForm({ ...slotForm, kelurahanFokus: e.target.value })}
                placeholder="Fokus kelurahan (opsional)"
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-800 dark:text-white w-44"
              />
              <button
                type="submit"
                disabled={allocatingSlot || !slotForm.tenantId}
                className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold disabled:opacity-50"
              >
                {allocatingSlot ? "Menyimpan..." : "Tetapkan Slot"}
              </button>
            </form>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
            {kecamatanSlots.map((k) => (
              <div
                key={k.kecamatan}
                className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 space-y-1"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    Kec. {k.kecamatan}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                      k.status === "BLANK_SPOT"
                        ? "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                        : k.status === "PENUH"
                        ? "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
                        : "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                    }`}
                  >
                    {k.occupiedSlots}/{k.maxMitra}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {k.mitras.length > 0
                    ? k.mitras.map((m) => m.namaMitra).join(", ")
                    : "Belum ada mitra (butuh min. 1)"}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filter / Search */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari berdasarkan nama mitra, slug, atau domain..."
          className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-white focus:outline-none focus:border-sky-500"
        />
      </div>

      {/* Error State Daftar Mitra */}
      {loadError && (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="text-sm font-medium">{loadError}</div>
          <button
            type="button"
            onClick={fetchTenants}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold self-start sm:self-auto"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Muat Ulang
          </button>
        </div>
      )}

      {/* Tenants Table */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-6 py-4">Mitra / Pengelola</th>
                <th className="px-6 py-4">Tipe & Lisensi</th>
                <th className="px-6 py-4">Domain Utama</th>
                <th className="px-6 py-4">Arsitektur Database</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-6 py-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                Array.from({ length: 4 }).map((_, idx) => (
                  <tr key={`skeleton-${idx}`} className="animate-pulse">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-lg bg-slate-200 dark:bg-slate-800" />
                        <div className="space-y-2">
                          <div className="h-3.5 w-40 rounded bg-slate-200 dark:bg-slate-800" />
                          <div className="h-2.5 w-24 rounded bg-slate-100 dark:bg-slate-800/70" />
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="h-6 w-24 rounded-md bg-slate-200 dark:bg-slate-800" />
                    </td>
                    <td className="px-6 py-4">
                      <div className="h-3.5 w-36 rounded bg-slate-200 dark:bg-slate-800" />
                    </td>
                    <td className="px-6 py-4">
                      <div className="h-6 w-24 rounded bg-slate-200 dark:bg-slate-800" />
                    </td>
                    <td className="px-6 py-4">
                      <div className="h-4 w-16 rounded bg-slate-200 dark:bg-slate-800" />
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="h-7 w-28 rounded-lg bg-slate-200 dark:bg-slate-800 ml-auto" />
                    </td>
                  </tr>
                ))
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center">
                    <div className="max-w-sm mx-auto space-y-2">
                      <Building2 className="w-9 h-9 text-slate-300 dark:text-slate-600 mx-auto" />
                      <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
                        {loadError
                          ? "Data mitra tidak tersedia"
                          : searchLower
                          ? "Mitra tidak ditemukan"
                          : "Belum ada mitra terdaftar"}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {loadError
                          ? "Periksa koneksi lalu klik Muat Ulang untuk mengambil data terbaru."
                          : searchLower
                          ? `Tidak ada mitra yang cocok dengan kata kunci "${search.trim()}".`
                          : "Tambahkan mitra baru melalui tombol Tambah Mitra Baru di atas."}
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                filtered.map((t) => {
                  const statusMeta = getTenantStatusMeta(t.status);
                  const domain = normalizeTextField(t.primaryDomain);
                  return (
                    <tr key={t.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center font-bold text-sm">
                            {getTenantInitials(t.namaMitra)}
                          </div>
                          <div>
                            <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                              {t.namaMitra}
                              {t.slug === "upsheru" && (
                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-500 font-bold border border-emerald-500/20">
                                  Pilot Showcase
                                </span>
                              )}
                              {t.slug === "o2w-core" && (
                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-sky-500/10 text-sky-500 font-bold border border-sky-500/20">
                                  Core Hub
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-400 font-mono">slug: {t.slug}</p>
                            {t.alamat ? (
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[260px]" title={t.alamat}>
                                {t.alamat}
                              </p>
                            ) : null}
                          </div>
                        </div>
                      </td>

                      <td className="px-6 py-4">
                        <span className="text-xs font-semibold px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 capitalize">
                          {formatTenantTypeLabel(t.tipe)}
                        </span>
                      </td>

                      <td className="px-6 py-4">
                        {domain ? (
                          <a
                            href={`https://${domain}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 hover:underline font-mono text-xs font-semibold"
                          >
                            {domain}
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          <span className="text-xs text-slate-400">Belum ada domain</span>
                        )}
                      </td>

                      <td className="px-6 py-4">
                        {t.dbType === "dedicated_db" ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded border border-emerald-200 dark:border-emerald-800">
                            <Database className="w-3 h-3" /> Dedicated DB (Per Tenant)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded">
                            <Server className="w-3 h-3" /> Central DB
                          </span>
                        )}
                      </td>

                      <td className="px-6 py-4">
                        <span className={`inline-flex items-center gap-1.5 text-xs font-semibold capitalize ${statusMeta.textClass}`}>
                          <span className={`w-2 h-2 rounded-full ${statusMeta.dotClass}`} />
                          {statusMeta.label}
                        </span>
                      </td>

                      <td className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {(!t.isBuiltin || t.slug === "upsheru") ? (
                            <button
                              type="button"
                              onClick={() => handleOpenSettings(t)}
                              className="px-3 py-1.5 rounded-lg bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 hover:bg-sky-100 dark:hover:bg-sky-900/40 text-xs font-bold transition-all flex items-center gap-1.5 shadow-sm"
                              title="Pengaturan WhatsApp (2 Nomor) & Payment Gateway"
                            >
                              <Settings className="w-3.5 h-3.5" />
                              <span>Pengaturan</span>
                            </button>
                          ) : (
                            <span
                              className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 text-xs font-semibold border border-slate-200/60 dark:border-slate-800"
                              title="Konfigurasi statis bawaan platform"
                            >
                              Bawaan Inti
                            </span>
                          )}

                          {domain ? (
                            <a
                              href={`https://${domain}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-zinc-200 transition-colors"
                            >
                              Buka Web
                            </a>
                          ) : null}

                          {/* Tombol Hapus Tenant */}
                          {t.slug !== "upsheru" && t.slug !== "ups-heru" && t.slug !== "o2w-core" ? (
                            <button
                              type="button"
                              onClick={() => handleOpenDelete(t)}
                              className="px-2.5 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900/50 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-xs font-bold transition-all flex items-center gap-1 shadow-sm"
                              title="Hapus Tenant & Seluruh Datanya"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Hapus</span>
                            </button>
                          ) : (
                            <span
                              className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800/50 text-slate-400 dark:text-slate-500 text-xs font-semibold flex items-center gap-1 cursor-not-allowed border border-slate-200/50 dark:border-slate-800/50"
                              title="Mitra Percontohan Nasional / Core Hub dilindungi dan tidak dapat dihapus"
                            >
                              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                              <span>Dilindungi</span>
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Konfirmasi Hapus Tenant */}
      {deleteModal.open && deleteModal.tenant && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm overflow-y-auto">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/60 p-6 sm:p-7 shadow-2xl space-y-5">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-500 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  Hapus Tenant Permanen
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Tindakan ini tidak dapat dibatalkan.
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/40 text-xs text-rose-800 dark:text-rose-300 space-y-2">
              <p className="font-semibold">
                Anda akan menghapus data tenant:
              </p>
              <div className="bg-white/80 dark:bg-slate-900/80 p-2.5 rounded-xl border border-rose-200 dark:border-rose-900/30 space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">Nama Mitra:</span>
                  <span className="font-bold text-slate-900 dark:text-white">{deleteModal.tenant.namaMitra}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Slug ID:</span>
                  <span className="font-mono font-bold text-rose-600 dark:text-rose-400">{deleteModal.tenant.slug}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Domain:</span>
                  <span className="font-mono text-slate-700 dark:text-slate-300">{deleteModal.tenant.primaryDomain}</span>
                </div>
              </div>
              <p className="text-[11px] text-rose-600 dark:text-rose-400 leading-relaxed pt-1">
                Seluruh data warga, rute supir, tagihan, dan konfigurasi tenant ini akan dihapus permanen.
              </p>
            </div>

            <form onSubmit={handleDeleteTenant} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Ketik slug <span className="font-mono text-rose-500 font-black">{deleteModal.tenant.slug}</span> untuk konfirmasi:
                </label>
                <input
                  type="text"
                  required
                  value={deleteModal.confirmInput}
                  onChange={(e) => setDeleteModal({ ...deleteModal, confirmInput: e.target.value })}
                  placeholder={deleteModal.tenant.slug}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setDeleteModal({ open: false, tenant: null, confirmInput: "", loading: false })}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-300 transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={deleteModal.confirmInput !== deleteModal.tenant.slug || deleteModal.loading}
                  className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs shadow-lg shadow-rose-600/30 transition-all flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {deleteModal.loading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Menghapus...</span>
                    </>
                  ) : (
                    <>
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Hapus Permanen</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Tambah Mitra */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm overflow-y-auto">
          <div className="w-full max-w-xl rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-2xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4 shrink-0">
              <div>
                <h3 className="text-xl font-bold text-slate-900 dark:text-white">Tambah Mitra Tenant Baru</h3>
                <p className="text-xs text-slate-500">Konfigurasi instansi dan database terisolasi mitra.</p>
              </div>
              <button
                onClick={() => setShowModal(false)}
                className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-white flex items-center justify-center"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateTenant} className="flex-1 min-h-0 flex flex-col">
              <div className="flex-1 min-h-0 overflow-y-auto py-4 space-y-4 pr-1">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Nama Mitra *
                    </label>
                    <input
                      type="text"
                      required
                      value={form.namaMitra}
                      onChange={(e) => setForm({ ...form, namaMitra: e.target.value })}
                      placeholder="Contoh: TPS 3R Sukatani"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-sm focus:outline-none focus:border-sky-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Slug ID Unik *
                    </label>
                    <input
                      type="text"
                      required
                      value={form.slug}
                      onChange={(e) => setForm({ ...form, slug: e.target.value })}
                      placeholder="contoh: tps-sukatani"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-sm font-mono focus:outline-none focus:border-sky-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Custom Domain (Opsional)
                    </label>
                    <input
                      type="text"
                      value={form.customDomain}
                      onChange={(e) => setForm({ ...form, customDomain: e.target.value })}
                      placeholder="contoh: tps-sukatani.id"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-sm focus:outline-none focus:border-sky-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Kecamatan Operasional Depok
                    </label>
                    <select
                      value={form.kecamatanUtama}
                      onChange={(e) => setForm({ ...form, kecamatanUtama: e.target.value, kota: "Kota Depok" })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-sm focus:outline-none focus:border-sky-500"
                    >
                      {["Beji", "Bojongsari", "Cilodong", "Cimanggis", "Cinere", "Cipayung", "Limo", "Pancoran Mas", "Sawangan", "Sukmajaya", "Tapos"].map((kec) => (
                        <option key={kec} value={kec}>Kec. {kec}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Database Connection String (Dedicated Database-per-Tenant)
                  </label>
                  <input
                    type="text"
                    value={form.dbConnectionString}
                    onChange={(e) => setForm({ ...form, dbConnectionString: e.target.value })}
                    placeholder="URL koneksi dari secret store"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-sm font-mono focus:outline-none focus:border-sky-500"
                  />
                  <p className="text-[11px] text-slate-400 mt-1">
                    Kosongkan jika mitra menggunakan shared database instance cluster.
                  </p>
                </div>

                {/* Monetisasi: Biaya Domain Flat 2jt & Komisi Platform */}
                <div className="p-4 rounded-2xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/60 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-sky-800 dark:text-sky-300 uppercase tracking-wider flex items-center gap-1.5">
                      <DollarSign className="w-3.5 h-3.5" /> Biaya Onboarding & Komisi Transaksi
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-400 font-bold">
                      Monetisasi SaaS
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Biaya Domain & Setup Awal (Flat)
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-2 text-xs font-bold text-slate-400">Rp</span>
                        <input
                          type="number"
                          value={form.domainSetupFee}
                          onChange={(e) => setForm({ ...form, domainSetupFee: Number(e.target.value) })}
                          className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs font-bold text-sky-600 dark:text-sky-400"
                        />
                      </div>
                      <p className="text-[10px] text-slate-500 mt-1">Skema WastePay Depok: Rp 0 (Gratis)</p>
                    </div>

                    <div className="flex flex-col justify-end">
                      <label className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.setupFeePaid}
                          onChange={(e) => setForm({ ...form, setupFeePaid: e.target.checked })}
                          className="w-4 h-4 rounded text-sky-600"
                        />
                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Setup Fee Telah Lunas Dibayar
                        </span>
                      </label>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Komisi Transaksi Flat (Rp)
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-2 text-xs font-bold text-slate-400">Rp</span>
                        <input
                          type="number"
                          value={form.platformFeeNominal}
                          onChange={(e) => setForm({ ...form, platformFeeNominal: Number(e.target.value) })}
                          className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs font-bold"
                        />
                      </div>
                      <p className="text-[10px] text-slate-500 mt-1">Default Rp 1.000 / transaksi</p>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Komisi Persentase per Transaksi (%)
                      </label>
                      <div className="relative">
                        <input
                          type="number"
                          step="0.1"
                          value={form.platformFeeRate}
                          onChange={(e) => setForm({ ...form, platformFeeRate: Number(e.target.value) })}
                          className="w-full pl-3 pr-7 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs font-bold"
                        />
                        <span className="absolute right-3 top-2 text-xs font-bold text-slate-400">%</span>
                      </div>
                      <p className="text-[10px] text-slate-500 mt-1">Misal 2.5% dari nominal tagihan</p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-sm font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-6 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-sm shadow-lg shadow-sky-600/25 disabled:opacity-50"
                >
                  {submitting ? "Menyimpan..." : "Simpan Mitra"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Pengaturan Layanan Mitra (WhatsApp 2 Nomor & Payment Gateway / Komisi) */}
      {selectedTenantForConfig && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200 overflow-y-auto">
          <div className="w-full max-w-3xl rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-2xl max-h-[90vh] flex flex-col">
            {/* Header Modal */}
            <div className="flex items-start justify-between border-b border-slate-100 dark:border-slate-800 pb-4 shrink-0">
              <div>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 text-[11px] font-bold uppercase tracking-wider mb-1 border border-sky-200 dark:border-sky-800">
                  <Settings className="w-3.5 h-3.5" />
                  Konfigurasi Layanan Multi-Tenant
                </div>
                <h3 className="text-xl font-extrabold text-slate-900 dark:text-white">
                  Pengaturan: {selectedTenantForConfig.namaMitra}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Domain: <span className="font-mono text-sky-600 dark:text-sky-400">{selectedTenantForConfig.primaryDomain}</span> • Paket: <span className="uppercase font-bold text-slate-700 dark:text-slate-300">{selectedTenantForConfig.tipe}</span>
                </p>
              </div>
              <button
                onClick={() => setSelectedTenantForConfig(null)}
                className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white flex items-center justify-center text-sm font-bold transition-colors"
              >
                ✕
              </button>
            </div>

            {/* Tab Navigation */}
            <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 py-3 shrink-0">
              <button
                type="button"
                onClick={() => setActiveConfigTab("wa")}
                className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all ${
                  activeConfigTab === "wa"
                    ? "bg-emerald-700 text-white shadow-md shadow-emerald-600/25"
                    : "text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                <Phone className="w-4 h-4" />
                <span>WhatsApp (2 Nomor) &amp; Kuota</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveConfigTab("payment")}
                className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all ${
                  activeConfigTab === "payment"
                    ? "bg-sky-600 text-white shadow-md shadow-sky-600/25"
                    : "text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                <CreditCard className="w-4 h-4" />
                <span>Payment Gateway &amp; Komisi</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveConfigTab("features")}
                className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all ${
                  activeConfigTab === "features"
                    ? "bg-purple-600 text-white shadow-md shadow-purple-600/25"
                    : "text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                <Sliders className="w-4 h-4" />
                <span>Modul &amp; Fitur Aktif</span>
              </button>
            </div>

            {configLoading ? (
              <div className="py-16 text-center space-y-3 flex-1 flex flex-col items-center justify-center">
                <Loader2 className="w-8 h-8 text-sky-600 animate-spin mx-auto" />
                <p className="text-xs text-slate-500">Memuat konfigurasi layanan mitra...</p>
              </div>
            ) : (
              <form onSubmit={handleSaveSettings} className="flex-1 min-h-0 flex flex-col">
                <div className="flex-1 min-h-0 overflow-y-auto py-4 space-y-6 pr-1">
                {/* TAB 1: WHATSAPP DUA NOMOR & KUOTA */}
                {activeConfigTab === "wa" && (
                  <div className="space-y-6">
                    {/* Mode Gateway Toggle */}
                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-3">
                      <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                        Mode Operasional WhatsApp Gateway
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <label
                          className={`p-3 rounded-xl border cursor-pointer flex items-start gap-3 transition-all ${
                            waConfig.gatewayMode === "dedicated_mitra"
                              ? "bg-emerald-500/10 border-emerald-500 text-slate-900 dark:text-white shadow-sm"
                              : "border-slate-200 dark:border-slate-800 hover:border-slate-300"
                          }`}
                        >
                          <input
                            type="radio"
                            name="waMode"
                            checked={waConfig.gatewayMode === "dedicated_mitra"}
                            onChange={() => setWaConfig({ ...waConfig, gatewayMode: "dedicated_mitra" })}
                            className="mt-1"
                          />
                          <div>
                            <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                              Nomor Mitra Mandiri (Dedicated)
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              Mitra memiliki 2 nomor WhatsApp sendiri (Bot Tagihan &amp; CS). Bebas kuota platform O2W.
                            </p>
                          </div>
                        </label>

                        <label
                          className={`p-3 rounded-xl border cursor-pointer flex items-start gap-3 transition-all ${
                            waConfig.gatewayMode === "shared_pool"
                              ? "bg-sky-500/10 border-sky-500 text-slate-900 dark:text-white shadow-sm"
                              : "border-slate-200 dark:border-slate-800 hover:border-slate-300"
                          }`}
                        >
                          <input
                            type="radio"
                            name="waMode"
                            checked={waConfig.gatewayMode === "shared_pool"}
                            onChange={() => setWaConfig({ ...waConfig, gatewayMode: "shared_pool" })}
                            className="mt-1"
                          />
                          <div>
                            <p className="text-xs font-bold text-sky-600 dark:text-sky-400">
                              Shared Platform Gateway (O2W Pool)
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              Menggunakan nomor gateway bersama O2W HERO. Kuota pesan dipotong dari jatah paket bulanan.
                            </p>
                          </div>
                        </label>
                      </div>
                    </div>

                    {/* DUA NOMOR WHATSAPP MITRA */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Device 1: Nomor WhatsApp Utama (Bot & Tagihan) */}
                      <div className="p-4 rounded-2xl bg-emerald-950/20 border border-emerald-500/30 space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-emerald-400 flex items-center gap-1.5 uppercase">
                            <Phone className="w-3.5 h-3.5" /> Nomor WhatsApp 1 (Utama)
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-bold">
                            Bot &amp; Tagihan
                          </span>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                            Nomor WhatsApp 1 (Format 08xx / 628xx)
                          </label>
                          <input
                            type="text"
                            value={waConfig.waNumber1 || ""}
                            onChange={(e) => setWaConfig({ ...waConfig, waNumber1: e.target.value })}
                            placeholder="Contoh: 081400782617"
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs font-mono focus:outline-none focus:border-emerald-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                            API Token Device 1 (Fonnte / Provider)
                          </label>
                          <input
                            type="password"
                            value={waConfig.waApiKey1 || ""}
                            onChange={(e) => setWaConfig({ ...waConfig, waApiKey1: e.target.value })}
                            placeholder="Ketik token API device 1..."
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs font-mono focus:outline-none focus:border-emerald-500"
                          />
                          <p className="text-[10px] text-slate-500 mt-1">
                            Diambil dari dashboard Fonnte / env server (<code className="text-emerald-400">WA_API_KEY_HERU</code>).
                          </p>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-400 mb-1">Label Device 1</label>
                          <input
                            type="text"
                            value={waConfig.waLabel1 || ""}
                            onChange={(e) => setWaConfig({ ...waConfig, waLabel1: e.target.value })}
                            className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs focus:outline-none focus:border-emerald-500"
                          />
                        </div>
                      </div>

                      {/* Device 2: Nomor WhatsApp CS & Pengaduan */}
                      <div className="p-4 rounded-2xl bg-sky-950/20 border border-sky-500/30 space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-sky-400 flex items-center gap-1.5 uppercase">
                            <MessageCircle className="w-3.5 h-3.5" /> Nomor WhatsApp 2 (CS)
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-300 font-bold">
                            CS &amp; Pengaduan
                          </span>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                            Nomor WhatsApp 2 (Format 08xx / 628xx)
                          </label>
                          <input
                            type="text"
                            value={waConfig.waNumber2 || ""}
                            onChange={(e) => setWaConfig({ ...waConfig, waNumber2: e.target.value })}
                            placeholder="Contoh: 085716251003"
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs font-mono focus:outline-none focus:border-sky-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                            API Token Device 2 (Jika Menggunakan Device Berbeda)
                          </label>
                          <input
                            type="password"
                            value={waConfig.waApiKey2 || ""}
                            onChange={(e) => setWaConfig({ ...waConfig, waApiKey2: e.target.value })}
                            placeholder="Opsional jika memakai 1 token multi-device..."
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs font-mono focus:outline-none focus:border-sky-500"
                          />
                          <p className="text-[10px] text-slate-500 mt-1">Kosongkan jika nomor 2 memakai gateway sama.</p>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-400 mb-1">Label Device 2</label>
                          <input
                            type="text"
                            value={waConfig.waLabel2 || ""}
                            onChange={(e) => setWaConfig({ ...waConfig, waLabel2: e.target.value })}
                            className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs focus:outline-none focus:border-sky-500"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Live Status Fonnte & Kuota Pemakaian Riil */}
                    <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <div>
                          <span className="text-xs font-bold text-white flex items-center gap-1.5 uppercase">
                            <Wifi className="w-3.5 h-3.5 text-emerald-400" /> Cek Kuota &amp; Status Fonnte Langsung
                          </span>
                          <p className="text-[11px] text-slate-400">
                            Ambil status koneksi, total kuota paket, dan sisa pemakaian dari API Fonnte.
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={fonnteCheck.loading}
                            onClick={() => handleCheckFonnte(1)}
                            className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-md shadow-emerald-600/20 disabled:opacity-50"
                          >
                            {fonnteCheck.loading ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <RefreshCw className="w-3.5 h-3.5" />
                            )}
                            Cek Device 1 (Utama)
                          </button>
                          {waConfig.waApiKey2 && (
                            <button
                              type="button"
                              disabled={fonnteCheck.loading}
                              onClick={() => handleCheckFonnte(2)}
                              className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-md shadow-sky-600/20 disabled:opacity-50"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              Cek Device 2 (CS)
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Display Data Hasil Cek Fonnte */}
                      {fonnteCheck.data && (
                        <div className="p-3.5 rounded-xl bg-slate-950 border border-emerald-500/40 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
                            <div className="flex items-center gap-2">
                              <span
                                className={`inline-block w-2.5 h-2.5 rounded-full ${
                                  fonnteCheck.data.connected ? "bg-emerald-400 animate-pulse" : "bg-rose-400"
                                }`}
                              />
                              <span className="text-xs font-bold text-white">
                                {fonnteCheck.data.connected ? "Perangkat Terhubung (Connect)" : "Perangkat Terputus"}
                              </span>
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-mono">
                                No: {fonnteCheck.data.device}
                              </span>
                            </div>
                            <span className="text-[11px] text-slate-400">
                              Paket: <strong className="text-emerald-400">{fonnteCheck.data.package}</strong> • Exp:{" "}
                              <span className="text-slate-300">{fonnteCheck.data.expired}</span>
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                            <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 text-center">
                              <span className="block text-[10px] uppercase font-bold text-slate-400">Total Kuota Fonnte</span>
                              <span className="text-sm font-extrabold text-white">
                                {fonnteCheck.data.quotaTotal?.toLocaleString("id-ID") || 0}
                              </span>
                            </div>
                            <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 text-center">
                              <span className="block text-[10px] uppercase font-bold text-amber-400">Pesan Terkirim</span>
                              <span className="text-sm font-extrabold text-amber-400">
                                {fonnteCheck.data.messagesUsed?.toLocaleString("id-ID") || 0}
                              </span>
                            </div>
                            <div className="p-2.5 rounded-lg bg-slate-900 border border-emerald-500/30 text-center">
                              <span className="block text-[10px] uppercase font-bold text-emerald-400">Sisa Kuota Aktif</span>
                              <span className="text-sm font-extrabold text-emerald-400">
                                {fonnteCheck.data.remainingQuota?.toLocaleString("id-ID") || 0}
                              </span>
                            </div>
                          </div>
                        </div>
                      )}

                      {fonnteCheck.error && (
                        <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-800 text-xs text-rose-300 flex items-center gap-2">
                          <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                          <span>{fonnteCheck.error}</span>
                        </div>
                      )}
                    </div>

                    {/* Konfigurasi Webhook Fonnte untuk Fitur Auto Message */}
                    <div className="p-4 rounded-2xl bg-sky-950/30 border border-sky-800/60 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-sky-400 uppercase tracking-wider flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5" /> Webhook Fonnte &amp; Fitur Auto Message
                        </span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-300 font-bold">
                          Interaktif Otomatis
                        </span>
                      </div>

                      <p className="text-xs text-slate-300 leading-relaxed">
                        Agar fitur <strong>Auto Message</strong> (balas tagihan instan, cek rekening kas, laporan pengangkutan, dan AI interaktif) aktif di nomor WhatsApp tenant ini, sambungkan Webhook URL berikut ke dashboard Fonnte mitra:
                      </p>

                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          readOnly
                          value={
                            selectedTenantForConfig
                              ? `${typeof window !== "undefined" ? window.location.origin : "https://o2whero.com"}/api/publik/wa-webhook?tenant=${selectedTenantForConfig.slug}`
                              : ""
                          }
                          className="flex-1 px-3 py-2 rounded-xl border border-sky-800 bg-slate-950 text-xs font-mono text-sky-300 select-all focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (!selectedTenantForConfig) return;
                            const url = `${typeof window !== "undefined" ? window.location.origin : "https://o2whero.com"}/api/publik/wa-webhook?tenant=${selectedTenantForConfig.slug}`;
                            navigator.clipboard.writeText(url);
                            setCopiedWebhook(true);
                            setTimeout(() => setCopiedWebhook(false), 2500);
                          }}
                          className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-md shadow-sky-600/25 shrink-0"
                        >
                          {copiedWebhook ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          {copiedWebhook ? "Tersalin!" : "Salin Webhook URL"}
                        </button>
                      </div>

                      <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-800 text-[11px] text-slate-400 space-y-1">
                        <p className="font-bold text-slate-300">Langkah Pemasangan di Fonnte:</p>
                        <ol className="list-decimal list-inside space-y-0.5 text-slate-300">
                          <li>Login ke dashboard Fonnte: <a href="https://md.fonnte.com" target="_blank" rel="noreferrer" className="text-sky-400 underline">md.fonnte.com</a></li>
                          <li>Buka menu <strong>Device</strong> &gt; Klik device nomor WA mitra.</li>
                          <li>Tempelkan Webhook URL di atas pada kolom <strong>Webhook</strong>.</li>
                          <li>Pastikan opsi <strong>Auto Read</strong> &amp; <strong>Webhook Status</strong> diaktifkan.</li>
                          <li>Simpan. Pesan masuk warga akan otomatis diproses dan dibalas oleh bot WastePay.</li>
                        </ol>
                      </div>
                    </div>

                    {/* Grup & Kontak Laporan Internal */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                          JID Grup WA Laporan Pembayaran (@g.us)
                        </label>
                        <input
                          type="text"
                          value={waConfig.waGroupTagihan || ""}
                          onChange={(e) => setWaConfig({ ...waConfig, waGroupTagihan: e.target.value })}
                          placeholder="Contoh: 120363432695009362@g.us"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs font-mono focus:outline-none focus:border-emerald-500"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                          JID Grup WA Laporan Pengaduan (@g.us)
                        </label>
                        <input
                          type="text"
                          value={waConfig.waGroupPengaduan || ""}
                          onChange={(e) => setWaConfig({ ...waConfig, waGroupPengaduan: e.target.value })}
                          placeholder="Contoh: 120363430666363149@g.us"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs font-mono focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                    </div>

                    {/* Manajemen Kuota Bulanan & Biaya Layanan Tambahan */}
                    <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-amber-500 uppercase tracking-wider flex items-center gap-1.5">
                          <Percent className="w-3.5 h-3.5" /> Kuota Pesan &amp; Biaya Layanan WhatsApp
                        </span>
                        <span className="text-[11px] text-amber-700 dark:text-amber-400 font-bold">
                          {quotaUsage.pesanTerkirim.toLocaleString("id-ID")} Pesan Terkirim Bulan Ini
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                            Kuota Bulanan Gratis (Paket)
                          </label>
                          <input
                            type="number"
                            value={quotaUsage.kuotaBulanan}
                            onChange={(e) => setQuotaUsage({ ...quotaUsage, kuotaBulanan: Number(e.target.value) })}
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs font-bold"
                          />
                          <p className="text-[10px] text-slate-400 mt-1">Starter: 1.000 • Pro: 5.000 • Enterprise: 20.000</p>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                            Saldo Kuota Top-Up (Rollover)
                          </label>
                          <input
                            type="number"
                            value={quotaUsage.kuotaTopup}
                            onChange={(e) => setQuotaUsage({ ...quotaUsage, kuotaTopup: Number(e.target.value) })}
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs font-bold text-emerald-700"
                          />
                          <p className="text-[10px] text-slate-400 mt-1">Tidak pernah hangus</p>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                            Biaya Tambahan / Pesan (Overage)
                          </label>
                          <div className="relative">
                            <span className="absolute left-3 top-2 text-xs font-bold text-slate-400">Rp</span>
                            <input
                              type="number"
                              value={quotaUsage.biayaPerPesanOverage}
                              onChange={(e) => setQuotaUsage({ ...quotaUsage, biayaPerPesanOverage: Number(e.target.value) })}
                              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs font-bold"
                            />
                          </div>
                          <p className="text-[10px] text-slate-400 mt-1">Standar O2W: Rp 150 - Rp 200</p>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 2: PAYMENT GATEWAY & KOMISI O2W HERO */}
                {activeConfigTab === "payment" && (
                  <div className="space-y-6">
                    {/* Mode Gateway Toggle */}
                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-3">
                      <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                        Arsitektur Akun Payment Gateway
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <label
                          className={`p-3 rounded-xl border cursor-pointer flex items-start gap-3 transition-all ${
                            paymentConfig.gatewayMode === "centralized_pool"
                              ? "bg-sky-500/10 border-sky-500 text-slate-900 dark:text-white shadow-sm"
                              : "border-slate-200 dark:border-slate-800 hover:border-slate-300"
                          }`}
                        >
                          <input
                            type="radio"
                            name="payMode"
                            checked={paymentConfig.gatewayMode === "centralized_pool"}
                            onChange={() => setPaymentConfig({ ...paymentConfig, gatewayMode: "centralized_pool" })}
                            className="mt-1"
                          />
                          <div>
                            <p className="text-xs font-bold text-sky-600 dark:text-sky-400">
                              Centralized Pool Bersihin (Default)
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              Mitra langsung aktif instan 5 menit tanpa syarat legalitas PT. Uang masuk pool Bersihin dan dicairkan berkala.
                            </p>
                          </div>
                        </label>

                        <label
                          className={`p-3 rounded-xl border cursor-pointer flex items-start gap-3 transition-all ${
                            paymentConfig.gatewayMode === "dedicated"
                              ? "bg-purple-500/10 border-purple-500 text-slate-900 dark:text-white shadow-sm"
                              : "border-slate-200 dark:border-slate-800 hover:border-slate-300"
                          }`}
                        >
                          <input
                            type="radio"
                            name="payMode"
                            checked={paymentConfig.gatewayMode === "dedicated"}
                            onChange={() => setPaymentConfig({ ...paymentConfig, gatewayMode: "dedicated" })}
                            className="mt-1"
                          />
                          <div>
                            <p className="text-xs font-bold text-purple-600 dark:text-purple-400">
                              Dedicated Merchant ID Mandiri
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              Khusus mitra DLH / Korporasi besar yang memiliki akun Duitku sendiri. Uang langsung masuk kas mitra.
                            </p>
                          </div>
                        </label>
                      </div>
                    </div>

                    {/* Kebijakan Fee Bearer & Komisi */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Kebijakan Pembebanan Biaya */}
                      <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
                        <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                          Kebijakan Pembebanan Biaya (Fee Bearer)
                        </label>
                        <select
                          value={paymentConfig.feeBearerPolicy}
                          onChange={(e) => setPaymentConfig({ ...paymentConfig, feeBearerPolicy: e.target.value })}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs font-bold focus:outline-none focus:border-sky-500"
                        >
                          <option value="hybrid">Hybrid (QRIS Fleksibel, VA Beban Warga) [Rekomendasi]</option>
                          <option value="customer">Customer Bearer (Semua Admin Ditambah ke Warga)</option>
                          <option value="tenant">Tenant Bearer (Bebas Biaya Admin - Disubsidi Mitra)</option>
                        </select>
                        <p className="text-[11px] text-slate-500">
                          {paymentConfig.feeBearerPolicy === "customer"
                            ? "Warga membayar tagihan pokok + biaya admin. Kas penerimaan mitra utuh 100%."
                            : paymentConfig.feeBearerPolicy === "tenant"
                            ? "Warga membayar nominal pokok murni. Biaya gateway & komisi dipotong dari saldo kas mitra."
                            : "Kombinasi paling adil: QRIS tetap terjangkau bagi warga, Virtual Account dibebankan penuh."}
                        </p>
                      </div>

                      {/* Komisi Platform WastePay */}
                      <div className="p-4 rounded-2xl bg-sky-950/20 border border-sky-500/30 space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-sky-400 uppercase tracking-wider flex items-center gap-1.5">
                            <DollarSign className="w-3.5 h-3.5" /> Komisi Platform WastePay
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-300 font-bold">
                            Pendapatan Bersih
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                              Komisi per Transaksi Lunas (Flat)
                            </label>
                            <div className="relative">
                              <span className="absolute left-3 top-2.5 text-xs font-bold text-slate-400">Rp</span>
                              <input
                                type="number"
                                value={paymentConfig.platformFeeNominal}
                                onChange={(e) => setPaymentConfig({ ...paymentConfig, platformFeeNominal: Number(e.target.value) })}
                                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs font-bold text-sky-400"
                              />
                            </div>
                            <p className="text-[10px] text-slate-400 mt-1">
                              Standar WastePay Depok: Rp 0 (pakai 5% Mitra / 10% WastePay)
                            </p>
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                              Komisi Persentase per Transaksi (%)
                            </label>
                            <div className="relative">
                              <input
                                type="number"
                                step="0.1"
                                value={paymentConfig.platformFeeRate}
                                onChange={(e) => setPaymentConfig({ ...paymentConfig, platformFeeRate: Number(e.target.value) })}
                                className="w-full pl-3 pr-7 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs font-bold text-sky-400"
                              />
                              <span className="absolute right-3 top-2.5 text-xs font-bold text-slate-400">%</span>
                            </div>
                            <p className="text-[10px] text-slate-400 mt-1">
                              Pola persentase dari tiap pembayaran yang berhasil
                            </p>
                          </div>
                        </div>

                        {/* Interactive Simulation Widget */}
                        <div className="p-3 rounded-xl bg-slate-900/80 border border-sky-800/40 text-[11px] text-slate-300 space-y-1">
                          <div className="font-bold text-sky-300 flex items-center gap-1">
                            <span>💡 Simulasi Pemotongan Komisi:</span>
                          </div>
                          <p>
                            Jika warga bayar tagihan <strong>Rp 50.000</strong>:
                          </p>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-200 font-mono text-[10px]">
                            <span>• Flat: <strong>Rp {paymentConfig.platformFeeNominal?.toLocaleString("id-ID") || 0}</strong></span>
                            <span>• Persentase ({paymentConfig.platformFeeRate || 0}%): <strong>Rp {Math.round(50000 * ((paymentConfig.platformFeeRate || 0) / 100)).toLocaleString("id-ID")}</strong></span>
                            <span className="text-sky-400 font-bold">• Total Komisi WastePay: Rp {(paymentConfig.platformFeeNominal + Math.round(50000 * ((paymentConfig.platformFeeRate || 0) / 100))).toLocaleString("id-ID")}</span>
                            <span className="text-emerald-400 font-bold">• Net Hak Mitra: Rp {(50000 - (paymentConfig.platformFeeNominal + Math.round(50000 * ((paymentConfig.platformFeeRate || 0) / 100)))).toLocaleString("id-ID")}</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Struktur Biaya Admin ke Warga */}
                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-3">
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider block">
                        Biaya Admin yang Ditagihkan ke Warga per Channel
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                            Admin Fee QRIS (Dinamis)
                          </label>
                          <div className="relative">
                            <span className="absolute left-3 top-2 text-xs font-bold text-slate-400">Rp</span>
                            <input
                              type="number"
                              value={paymentConfig.adminFeeQris}
                              onChange={(e) => setPaymentConfig({ ...paymentConfig, adminFeeQris: Number(e.target.value) })}
                              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs font-bold"
                            />
                          </div>
                          <p className="text-[10px] text-emerald-700 mt-1">MDR Duitku 0.7% (~Rp 210)</p>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                            Admin Fee Virtual Account
                          </label>
                          <div className="relative">
                            <span className="absolute left-3 top-2 text-xs font-bold text-slate-400">Rp</span>
                            <input
                              type="number"
                              value={paymentConfig.adminFeeVa}
                              onChange={(e) => setPaymentConfig({ ...paymentConfig, adminFeeVa: Number(e.target.value) })}
                              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs font-bold"
                            />
                          </div>
                          <p className="text-[10px] text-slate-400 mt-1">BCA/Mandiri/BRI (~Rp 3.000)</p>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                            Admin Fee E-Wallet
                          </label>
                          <div className="relative">
                            <span className="absolute left-3 top-2 text-xs font-bold text-slate-400">Rp</span>
                            <input
                              type="number"
                              value={paymentConfig.adminFeeEwallet}
                              onChange={(e) => setPaymentConfig({ ...paymentConfig, adminFeeEwallet: Number(e.target.value) })}
                              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs font-bold"
                            />
                          </div>
                          <p className="text-[10px] text-slate-400 mt-1">OVO / DANA / ShopeePay</p>
                        </div>
                      </div>
                    </div>

                    {/* Rekening Pencairan Kas Mitra (Settlement) */}
                    <div className="p-4 rounded-2xl bg-teal-950/20 border border-teal-500/30 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-teal-400 uppercase tracking-wider flex items-center gap-1.5">
                          <Wallet className="w-3.5 h-3.5" /> Rekening Pencairan Kas Mitra (Disbursement Payout)
                        </span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-teal-500/20 text-teal-300 font-bold capitalize">
                          Jadwal: {paymentConfig.payoutSchedule}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-400 mb-1">Nama Bank</label>
                          <select
                            value={paymentConfig.bankName || "BCA"}
                            onChange={(e) => setPaymentConfig({ ...paymentConfig, bankName: e.target.value })}
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs font-bold"
                          >
                            <option value="BCA">Bank BCA</option>
                            <option value="MANDIRI">Bank Mandiri</option>
                            <option value="BRI">Bank BRI</option>
                            <option value="BNI">Bank BNI</option>
                            <option value="BJB">Bank BJB</option>
                            <option value="BSI">Bank Syariah Indonesia (BSI)</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-400 mb-1">Nomor Rekening</label>
                          <input
                            type="text"
                            value={paymentConfig.bankAccountNumber || ""}
                            onChange={(e) => setPaymentConfig({ ...paymentConfig, bankAccountNumber: e.target.value })}
                            placeholder="Nomor rekening mitra..."
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs font-mono font-bold"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-400 mb-1">Atas Nama Pemilik</label>
                          <input
                            type="text"
                            value={paymentConfig.bankAccountHolder || ""}
                            onChange={(e) => setPaymentConfig({ ...paymentConfig, bankAccountHolder: e.target.value })}
                            placeholder="Nama pemilik rekening..."
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs font-bold"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 3: FEATURE FLAGS & MODUL TENANT */}
                {activeConfigTab === "features" && (
                  <div className="space-y-6">
                    <div className="p-4 rounded-2xl bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800 space-y-2">
                      <h3 className="text-xs font-bold text-purple-900 dark:text-purple-300 uppercase tracking-wider flex items-center gap-2">
                        <Sliders className="w-4 h-4" />
                        Feature Flags &amp; Modul Tenant (1 Database Multi-Tenant)
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        Pilih modul opsional yang dapat diakses oleh tenant ini. Modul yang dinonaktifkan akan otomatis disembunyikan dari sidebar, navbar publik, dan API route.
                      </p>
                    </div>

                    {/* Modul Inti Permanen */}
                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2">
                      <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Modul Inti Permanen (Selalu Aktif)
                      </span>
                      <div className="flex flex-wrap gap-2 pt-1">
                        {[
                          "Dashboard",
                          "Pusat Pelanggan",
                          "Tagihan Retribusi",
                          "Kasir & QRIS",
                          "Log Pengangkutan",
                          "Tim Petugas",
                          "Armada Kendaraan",
                          "Laporan Keuangan",
                          "Pengaturan",
                        ].map((name) => (
                          <span
                            key={name}
                            className="px-2.5 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-950/70 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs font-semibold"
                          >
                            ✓ {name}
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Modul Pilihan Opsional */}
                    <div className="space-y-3">
                      <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                        Modul Tambahan &amp; Operasional Pilihan
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {[
                          { key: "marketplace", label: "Marketplace / Toko Kompos", desc: "Katalog produk olahan kompos & kasir pupuk" },
                          { key: "artikel", label: "Edukasi & CMS Artikel", desc: "Publikasi berita edukasi pemilahan sampah" },
                          { key: "ai_command", label: "AI Command Hub & Approval", desc: "Otomasi AI perintah suara/teks & approval gate" },
                          { key: "pickup_incidental", label: "Jemput Sampah Insidental", desc: "Layanan on-demand sampah puing, ranting, kasur" },
                          { key: "sticker", label: "Cetak Barcode QR Pelanggan", desc: "Generator stiker tempel rumah warga" },
                          { key: "transit_tpa", label: "Titik Transit & Manifest TPA", desc: "Pencatatan depo transit & tonase TPA resmi" },
                          { key: "chat_internal", label: "Chat Koordinasi Petugas", desc: "Komunikasi real-time admin ↔ supir lapangan" },
                          { key: "absensi_klaim", label: "Presensi GPS & Klaim Dana", desc: "Absen selfie supir & reimbursement operasional" },
                        ].map((feat) => {
                          const isChecked = selectedFeatures.includes(feat.key);
                          return (
                            <label
                              key={feat.key}
                              className={`p-3.5 rounded-2xl border cursor-pointer flex items-start gap-3 transition-all ${
                                isChecked
                                  ? "bg-purple-50/50 dark:bg-purple-950/20 border-purple-500 shadow-sm"
                                  : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 opacity-75 hover:opacity-100"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedFeatures([...selectedFeatures, feat.key]);
                                  } else {
                                    setSelectedFeatures(selectedFeatures.filter((k) => k !== feat.key));
                                  }
                                }}
                                className="mt-0.5 w-4 h-4 rounded text-purple-600 focus:ring-purple-500"
                              />
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-bold text-slate-900 dark:text-white leading-tight">{feat.label}</p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{feat.desc}</p>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
                </div>

                {/* Footer Modal Actions */}
                <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSelectedTenantForConfig(null)}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs sm:text-sm font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={configSaving}
                    className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-sky-600 to-teal-600 hover:from-sky-500 hover:to-teal-500 text-white font-bold text-xs sm:text-sm shadow-lg shadow-sky-600/25 transition-all flex items-center gap-2 disabled:opacity-50"
                  >
                    {configSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    <span>{configSaving ? "Menyimpan..." : "Simpan Pengaturan Mitra"}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function TenantsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-sm text-slate-500 dark:text-zinc-400">
          Memuat data tenant...
        </div>
      }
    >
      <TenantsContent />
    </Suspense>
  );
}
