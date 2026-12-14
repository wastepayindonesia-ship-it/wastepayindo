"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ShoppingBag,
  Sparkles,
  Plus,
  Edit3,
  Trash2,
  ExternalLink,
  Settings,
  CheckCircle2,
  AlertCircle,
  Upload,
  Link2,
  Eye,
  EyeOff,
  Save,
  X,
  RefreshCw,
  MousePointerClick,
} from "lucide-react";
import { useToast } from "@/components/Toast";
import ConfirmDialog from "@/components/ConfirmDialog";

interface AdminProduct {
  id: number;
  kodeBarang: string | null;
  title: string;
  slug: string;
  description: string | null;
  imageUrl: string;
  affiliateUrl: string;
  originalUrl: string | null;
  shopId: string | null;
  itemId: string | null;
  shopName: string | null;
  category: string;
  price: number;
  priceMax: number | null;
  rating: number | null;
  salesCount: number | null;
  commissionRate: string | null;
  badge: string | null;
  isFeatured: boolean;
  isActive: boolean;
  clicks: number;
  sortOrder: number;
}

interface CategoryOpt {
  slug: string;
  label: string;
}

const EMPTY_FORM = {
  kodeBarang: "",
  title: "",
  description: "",
  imageUrl: "",
  affiliateUrl: "",
  originalUrl: "",
  shopId: "",
  itemId: "",
  shopName: "",
  category: "tempat_sampah",
  price: "",
  priceMax: "",
  rating: "",
  salesCount: "",
  commissionRate: "",
  badge: "",
  isFeatured: false,
  isActive: true,
  sortOrder: "0",
};

export default function ManajemenMarketplacePage() {
  const { showToast } = useToast();
  const [tab, setTab] = useState<"katalog" | "api">("katalog");

  const [items, setItems] = useState<AdminProduct[]>([]);
  const [categories, setCategories] = useState<CategoryOpt[]>([]);
  const [loading, setLoading] = useState(true);

  // Shopee Open API status
  const [apiStatus, setApiStatus] = useState<{
    configured: boolean;
    source: string | null;
    appIdMasked: string | null;
  }>({ configured: false, source: null, appIdMasked: null });
  const [appId, setAppId] = useState("");
  const [appSecret, setAppSecret] = useState("");
  const [savingApi, setSavingApi] = useState(false);
  const [testingApi, setTestingApi] = useState(false);

  // Modal Add/Edit
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [pasteUrl, setPasteUrl] = useState("");
  const [lookingUp, setLookingUp] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [savingItem, setSavingItem] = useState(false);
  const [lookupHint, setLookupHint] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<AdminProduct | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [resItems, resApi] = await Promise.all([
        fetch("/api/admin/marketplace/items"),
        fetch("/api/admin/marketplace/shopee-config"),
      ]);
      const jsonItems = await resItems.json().catch(() => null);
      if (jsonItems?.ok) {
        setItems(jsonItems.data || []);
        setCategories(jsonItems.categories || []);
      }
      const jsonApi = await resApi.json().catch(() => null);
      if (jsonApi?.ok) {
        setApiStatus({
          configured: Boolean(jsonApi.configured),
          source: jsonApi.source || null,
          appIdMasked: jsonApi.appIdMasked || null,
        });
      }
    } catch {
      showToast("Gagal memuat data marketplace", "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function openNewModal() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setPasteUrl("");
    setLookupHint(null);
    setModalOpen(true);
  }

  function openEditModal(item: AdminProduct) {
    setEditingId(item.id);
    setForm({
      kodeBarang: item.kodeBarang || "",
      title: item.title,
      description: item.description || "",
      imageUrl: item.imageUrl,
      affiliateUrl: item.affiliateUrl,
      originalUrl: item.originalUrl || "",
      shopId: item.shopId || "",
      itemId: item.itemId || "",
      shopName: item.shopName || "",
      category: item.category,
      price: item.price ? String(item.price) : "",
      priceMax: item.priceMax ? String(item.priceMax) : "",
      rating: item.rating ? String(item.rating) : "",
      salesCount: item.salesCount ? String(item.salesCount) : "",
      commissionRate: item.commissionRate || "",
      badge: item.badge || "",
      isFeatured: item.isFeatured,
      isActive: item.isActive,
      sortOrder: String(item.sortOrder || 0),
    });
    setPasteUrl(item.affiliateUrl);
    setLookupHint(null);
    setModalOpen(true);
  }

  async function handleLookupShopee() {
    if (!pasteUrl.trim()) {
      showToast("Tempel link produk atau shortlink Shopee dulu", "error");
      return;
    }
    setLookingUp(true);
    setLookupHint(null);
    try {
      const res = await fetch("/api/admin/marketplace/lookup-shopee", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: pasteUrl.trim() }),
      });
      const json = await res.json();
      if (!json.ok) {
        showToast(json.error || "Link Shopee tidak valid", "error");
        return;
      }

      if (json.duplicate && (!editingId || json.duplicate.id !== editingId)) {
        setLookupHint(`Perhatian: produk ini sudah ada di katalog (${json.duplicate.title}).`);
      } else if (json.apiWarning) {
        setLookupHint(json.apiWarning);
      } else if (json.message) {
        setLookupHint(json.message);
      }

      const p = json.parsed || {};
      setForm((prev) => ({
        ...prev,
        title: p.title || prev.title,
        imageUrl: p.imageUrl || prev.imageUrl,
        affiliateUrl: p.affiliateUrl || prev.affiliateUrl,
        originalUrl: p.originalUrl || prev.originalUrl,
        shopId: p.shopId || prev.shopId,
        itemId: p.itemId || prev.itemId,
        shopName: p.shopName || prev.shopName,
        price: p.price ? String(p.price) : prev.price,
        priceMax: p.priceMax ? String(p.priceMax) : prev.priceMax,
        rating: p.rating ? String(p.rating) : prev.rating,
        salesCount: p.salesCount ? String(p.salesCount) : prev.salesCount,
        commissionRate: p.commissionRate || prev.commissionRate,
      }));

      if (json.apiConnected && p.title && p.imageUrl) {
        showToast("Judul, foto, & harga berhasil ditarik otomatis dari Shopee API!");
      } else {
        showToast("Link Shopee berhasil diproses.");
      }
    } catch {
      showToast("Gagal menghubungi server", "error");
    } finally {
      setLookingUp(false);
    }
  }

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImg(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/admin/marketplace/upload-image", {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (json.ok && json.url) {
        setForm((prev) => ({ ...prev, imageUrl: json.url }));
        showToast("Foto berhasil diunggah");
      } else {
        showToast(json.error || "Gagal unggah foto", "error");
      }
    } catch {
      showToast("Gagal unggah foto", "error");
    } finally {
      setUploadingImg(false);
      e.target.value = "";
    }
  }

  async function handleSaveItem(e: React.FormEvent) {
    e.preventDefault();
    if (savingItem) return;
    setSavingItem(true);
    try {
      const endpoint = editingId
        ? `/api/admin/marketplace/items/${editingId}`
        : "/api/admin/marketplace/items";
      const method = editingId ? "PUT" : "POST";

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          price: Number(form.price) || 0,
          priceMax: form.priceMax ? Number(form.priceMax) : null,
          rating: form.rating ? Number(form.rating) : null,
          salesCount: form.salesCount ? Number(form.salesCount) : null,
          sortOrder: Number(form.sortOrder) || 0,
        }),
      });
      const json = await res.json();
      if (!json.ok) {
        showToast(json.error || "Gagal menyimpan produk", "error");
        return;
      }
      showToast(editingId ? "Produk diperbarui" : "Produk ditambahkan ke katalog");
      setModalOpen(false);
      loadData();
    } catch {
      showToast("Gagal menghubungi server", "error");
    } finally {
      setSavingItem(false);
    }
  }

  async function handleToggleActive(item: AdminProduct) {
    try {
      const res = await fetch(`/api/admin/marketplace/items/${item.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !item.isActive }),
      });
      const json = await res.json();
      if (json.ok) {
        showToast(item.isActive ? "Produk disembunyikan" : "Produk ditayangkan");
        loadData();
      }
    } catch {
      showToast("Gagal mengubah status produk", "error");
    }
  }

  async function handleDeleteConfirmed() {
    if (!deleteTarget) return;
    try {
      const res = await fetch(`/api/admin/marketplace/items/${deleteTarget.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (json.ok) {
        showToast("Produk dihapus");
        setDeleteTarget(null);
        loadData();
      } else {
        showToast(json.error || "Gagal menghapus produk", "error");
      }
    } catch {
      showToast("Gagal menghapus produk", "error");
    }
  }

  async function handleSaveApi(e: React.FormEvent) {
    e.preventDefault();
    setSavingApi(true);
    try {
      const res = await fetch("/api/admin/marketplace/shopee-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save", appId, appSecret }),
      });
      const json = await res.json();
      if (!json.ok) {
        showToast(json.error || "Gagal menyimpan kredensial", "error");
        return;
      }
      setAppId("");
      setAppSecret("");
      setApiStatus({
        configured: true,
        source: json.source || "tenant_db",
        appIdMasked: json.appIdMasked || null,
      });
      if (json.testedOk) {
        showToast("Kredensial tersimpan & koneksi Shopee Open API berhasil!");
      } else {
        showToast(`Tersimpan, namun tes koneksi gagal: ${json.testError || "periksa App ID/Secret"}`, "error");
      }
    } catch {
      showToast("Gagal menghubungi server", "error");
    } finally {
      setSavingApi(false);
    }
  }

  async function handleTestApi() {
    setTestingApi(true);
    try {
      const res = await fetch("/api/admin/marketplace/shopee-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test", appId, appSecret }),
      });
      const json = await res.json();
      if (json.ok) {
        showToast(json.message || "Koneksi Shopee Open API berhasil!");
      } else {
        showToast(json.error || "Tes koneksi gagal", "error");
      }
    } catch {
      showToast("Gagal tes koneksi", "error");
    } finally {
      setTestingApi(false);
    }
  }

  const totalClicks = items.reduce((s, i) => s + (i.clicks || 0), 0);

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <ShoppingBag className="w-6 h-6 text-[#ee4d2d]" />
            <span>Shopee Affiliate Marketplace</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400 mt-1">
            Tempel link Shopee untuk menarik judul & foto otomatis lewat Shopee Affiliate Open API.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/marketplace"
            target="_blank"
            className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 text-xs font-bold text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5"
          >
            <span>Lihat Katalog</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
          <button
            type="button"
            onClick={openNewModal}
            className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Produk Shopee</span>
          </button>
        </div>
      </div>

      {/* Summary & API Status Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <span className="text-xs text-slate-500 block">Produk Tayang</span>
            <span className="text-2xl font-black text-slate-900 dark:text-white">
              {items.filter((i) => i.isActive).length}
              <span className="text-xs font-medium text-slate-400 ml-1">/ {items.length}</span>
            </span>
          </div>
          <ShoppingBag className="w-8 h-8 text-emerald-700/30" />
        </div>

        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <span className="text-xs text-slate-500 block">Total Klik ke Shopee</span>
            <span className="text-2xl font-black text-[#ee4d2d]">{totalClicks.toLocaleString("id-ID")}</span>
          </div>
          <MousePointerClick className="w-8 h-8 text-[#ee4d2d]/30" />
        </div>

        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <span className="text-xs text-slate-500 block">Shopee Open API</span>
            {apiStatus.configured ? (
              <span className="text-sm font-extrabold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1 mt-1">
                <CheckCircle2 className="w-4 h-4" /> Terkonfigurasi ({apiStatus.appIdMasked})
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setTab("api")}
                className="text-xs font-bold text-amber-700 dark:text-amber-400 hover:underline inline-flex items-center gap-1 mt-1"
              >
                <AlertCircle className="w-4 h-4" /> Belum diatur — Klik untuk isi
              </button>
            )}
          </div>
          <Sparkles className="w-8 h-8 text-amber-500/30" />
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-slate-200 dark:border-zinc-800">
        <button
          type="button"
          onClick={() => setTab("katalog")}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-colors ${
            tab === "katalog"
              ? "border-emerald-700 text-emerald-700 dark:text-emerald-400"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          Katalog Produk ({items.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("api")}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-colors inline-flex items-center gap-1.5 ${
            tab === "api"
              ? "border-emerald-700 text-emerald-700 dark:text-emerald-400"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          <Settings className="w-3.5 h-3.5" />
          <span>Pengaturan Shopee Open API</span>
        </button>
      </div>

      {/* Tab 1: Product Table */}
      {tab === "katalog" && (
        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl overflow-hidden shadow-sm">
          {loading ? (
            <div className="p-12 text-center text-xs text-slate-500">Memuat katalog...</div>
          ) : items.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <p className="text-sm font-bold text-slate-800 dark:text-zinc-200">
                Belum ada produk di katalog
              </p>
              <button
                type="button"
                onClick={openNewModal}
                className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold"
              >
                + Tambah Produk Pertama
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-zinc-800">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-zinc-800/40"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <img
                      src={item.imageUrl || "/images/upsheru-product-fallback.svg"}
                      alt={item.title}
                      className="w-16 h-16 rounded-xl object-cover bg-slate-100 shrink-0 border border-slate-200 dark:border-zinc-700"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src = "/images/upsheru-product-fallback.svg";
                      }}
                    />
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {item.kodeBarang && (
                          <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300">
                            {item.kodeBarang}
                          </span>
                        )}
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            item.isActive
                              ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                              : "bg-slate-100 text-slate-500 dark:bg-zinc-800 dark:text-zinc-400"
                          }`}
                        >
                          {item.isActive ? "Tayang" : "Nonaktif"}
                        </span>
                        {item.commissionRate && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-orange-50 text-[#ee4d2d]">
                            Komisi {item.commissionRate}
                          </span>
                        )}
                      </div>
                      <h3 className="font-bold text-sm text-slate-900 dark:text-white line-clamp-1">
                        {item.title}
                      </h3>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                        <span className="font-bold text-[#ee4d2d]">
                          Rp {item.price.toLocaleString("id-ID")}
                        </span>
                        <span>• {item.clicks} klik</span>
                        <a
                          href={item.affiliateUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1"
                        >
                          <span>Link Shopee</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleActive(item)}
                      title={item.isActive ? "Sembunyikan" : "Tayangkan"}
                      className="p-2 rounded-xl border border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800"
                    >
                      {item.isActive ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(item)}
                      title="Edit"
                      className="p-2 rounded-xl border border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      title="Hapus"
                      className="p-2 rounded-xl border border-rose-200 dark:border-rose-900/50 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Shopee Open API Credentials */}
      {tab === "api" && (
        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-5 sm:p-6 max-w-xl space-y-5 shadow-sm">
          <div className="space-y-1">
            <h2 className="font-extrabold text-base text-slate-900 dark:text-white">
              Kredensial Shopee Affiliate Open API
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400 leading-relaxed">
              Ambil <strong>App ID</strong> dan <strong>App Secret</strong> dari menu <strong>Open API</strong> di dashboard{" "}
              <code className="text-emerald-700 dark:text-emerald-400">affiliate.shopee.co.id</code>{" "}
              (atau uji skema query di{" "}
              <a
                href="https://open-api.affiliate.shopee.co.id/explorer/v2"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-300"
              >
                Open API Explorer V2
              </a>
              ). Kredensial disimpan terenkripsi AES-256-GCM di server.
            </p>
          </div>

          <form onSubmit={handleSaveApi} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                App ID
              </label>
              <input
                type="text"
                value={appId}
                onChange={(e) => setAppId(e.target.value)}
                placeholder={apiStatus.appIdMasked ? `Tersimpan (${apiStatus.appIdMasked}) — isi untuk ganti` : "Contoh: 11314392149"}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                App Secret
              </label>
              <input
                type="password"
                value={appSecret}
                onChange={(e) => setAppSecret(e.target.value)}
                placeholder={apiStatus.configured ? "•••••••••••• (isi untuk ganti)" : "Tempel App Secret Shopee Affiliate"}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <button
                type="submit"
                disabled={savingApi}
                className="px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Save className="w-4 h-4" />
                <span>{savingApi ? "Menyimpan..." : "Simpan & Tes Koneksi"}</span>
              </button>

              <button
                type="button"
                onClick={handleTestApi}
                disabled={testingApi}
                className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 text-xs font-bold text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${testingApi ? "animate-spin" : ""}`} />
                <span>{testingApi ? "Menguji..." : "Tes Koneksi"}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add/Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl w-full max-w-xl p-5 sm:p-6 space-y-5 shadow-2xl my-auto">
            <div className="flex items-center justify-between">
              <h2 className="font-black text-base text-slate-900 dark:text-white">
                {editingId ? "Edit Produk Shopee" : "Tambah Produk Shopee Affiliate"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-full text-slate-400 hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* 1-Click Shopee Link Lookup */}
            <div className="p-3.5 rounded-2xl bg-orange-50/70 dark:bg-orange-950/20 border border-orange-200 dark:border-orange-900/50 space-y-2">
              <label className="block text-xs font-bold text-[#ee4d2d]">
                1. Tempel Link Produk / Shortlink Shopee (Tarik Judul & Foto Otomatis)
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={pasteUrl}
                  onChange={(e) => setPasteUrl(e.target.value)}
                  placeholder="https://s.shopee.co.id/... atau https://shopee.co.id/...-i.123.456"
                  className="flex-1 px-3 py-2 rounded-xl border border-orange-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                />
                <button
                  type="button"
                  onClick={handleLookupShopee}
                  disabled={lookingUp}
                  className="px-3.5 py-2 rounded-xl bg-[#ee4d2d] hover:bg-[#d73211] disabled:opacity-50 text-white text-xs font-bold shrink-0 inline-flex items-center gap-1.5"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>{lookingUp ? "Menarik..." : "Tarik Data"}</span>
                </button>
              </div>
              {lookupHint && (
                <p className="text-[11px] text-amber-700 dark:text-amber-300 leading-relaxed">
                  {lookupHint}
                </p>
              )}
            </div>

            <form onSubmit={handleSaveItem} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold mb-1">Judul Produk *</label>
                  <input
                    type="text"
                    required
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Kode Barang</label>
                  <input
                    type="text"
                    value={form.kodeBarang}
                    onChange={(e) => setForm({ ...form, kodeBarang: e.target.value })}
                    placeholder="TS-03"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">Link Affiliate Shopee *</label>
                <input
                  type="url"
                  required
                  value={form.affiliateUrl}
                  onChange={(e) => setForm({ ...form, affiliateUrl: e.target.value })}
                  placeholder="https://s.shopee.co.id/..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                />
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-bold">URL Foto Produk / Upload *</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={form.imageUrl}
                    onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                    placeholder="https://down-id.img.susercontent.com/... atau upload"
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                  />
                  <label className="px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 text-xs font-bold cursor-pointer hover:bg-slate-50 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5 shrink-0">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingImg ? "..." : "Upload"}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleImageUpload}
                      className="hidden"
                    />
                  </label>
                </div>
                {form.imageUrl && (
                  <img
                    src={form.imageUrl}
                    alt="Preview"
                    className="w-24 h-16 rounded-lg object-cover border border-slate-200 dark:border-zinc-700"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = "/images/upsheru-product-fallback.svg";
                    }}
                  />
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold mb-1">Kategori</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                  >
                    {categories.map((c) => (
                      <option key={c.slug} value={c.slug}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Harga (Rp)</label>
                  <input
                    type="number"
                    min="0"
                    value={form.price}
                    onChange={(e) => setForm({ ...form, price: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Badge (Opsional)</label>
                  <input
                    type="text"
                    value={form.badge}
                    onChange={(e) => setForm({ ...form, badge: e.target.value })}
                    placeholder="Rekomendasi"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">Catatan / Alasan Rekomendasi</label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs pt-1">
                <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.isActive}
                    onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                  />
                  <span>Tayangkan di Katalog</span>
                </label>
                <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.isFeatured}
                    onChange={(e) => setForm({ ...form, isFeatured: e.target.checked })}
                  />
                  <span>Utamakan di Urutan Atas</span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 text-xs font-bold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingItem}
                  className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-bold"
                >
                  {savingItem ? "Menyimpan..." : "Simpan Produk"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Produk Affiliate?"
        message={`Produk "${deleteTarget?.title || ""}" akan dihapus dari katalog Shopee Affiliate.`}
        confirmText="Hapus"
        variant="danger"
        onConfirm={handleDeleteConfirmed}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
