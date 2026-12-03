"use client";

import { useState, useMemo, useEffect } from "react";
import { X, Send, Copy, Check } from "lucide-react";
import { useToast } from "@/components/Toast";
import { buildPickupForwardMessage } from "@/lib/pickup-helpers";
import type { KendaraanItem, PesananPickup, PetugasItem } from "./PickupTypes";

const DEFAULT_GROUP_ID = "120363430666363149@g.us";
const DEFAULT_GROUP_NAME = "Grup Operasional Armada WA";

interface ForwardPickupModalProps {
  order: PesananPickup | null;
  petugasList: PetugasItem[];
  kendaraanList: KendaraanItem[];
  onClose: () => void;
  onSuccess: () => void;
}

export default function ForwardPickupModal({
  order,
  petugasList,
  kendaraanList,
  onClose,
  onSuccess,
}: ForwardPickupModalProps) {
  const { showToast } = useToast();

  const petugasWithWa = useMemo(
    () => petugasList.filter((p) => Boolean(p.noTelepon && p.noTelepon.trim())),
    [petugasList]
  );

  const [targetType, setTargetType] = useState<"petugas" | "grup" | "custom">("petugas");
  const [selectedPetugasId, setSelectedPetugasId] = useState<number | "">("");
  const [selectedKendaraanId, setSelectedKendaraanId] = useState<number | "">("");
  const [groupJid, setGroupJid] = useState(DEFAULT_GROUP_ID);
  const [customName, setCustomName] = useState("");
  const [customPhone, setCustomPhone] = useState("");
  const [catatanAdmin, setCatatanAdmin] = useState("");
  const [autoAssignStatus, setAutoAssignStatus] = useState(true);
  const [notifyCustomer, setNotifyCustomer] = useState(false);
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!order) return;
    setCatatanAdmin(order.catatanPetugas || "");
    setAutoAssignStatus(["menunggu_konfirmasi", "dikonfirmasi"].includes(order.status));
    setNotifyCustomer(false);
    setSelectedKendaraanId(order.kendaraanId ?? "");

    try {
      const savedGroup = localStorage.getItem("pickup_wa_group_jid");
      if (savedGroup) setGroupJid(savedGroup);
    } catch {
      // ignore storage errors
    }

    if (order.petugasId && petugasWithWa.some((p) => p.id === order.petugasId)) {
      setTargetType("petugas");
      setSelectedPetugasId(order.petugasId);
    } else if (petugasWithWa.length > 0) {
      setTargetType("petugas");
      setSelectedPetugasId(petugasWithWa[0].id);
    } else {
      setTargetType("grup");
      setSelectedPetugasId("");
    }
  }, [order, petugasWithWa]);

  useEffect(() => {
    if (!order) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [order, onClose]);

  const currentTarget = useMemo(() => {
    if (targetType === "grup") {
      return {
        nama: DEFAULT_GROUP_NAME,
        phone: groupJid.trim(),
        isGroup: true,
      };
    }
    if (targetType === "custom") {
      return {
        nama: customName.trim() || "Driver / Mitra Lapangan",
        phone: customPhone.trim(),
        isGroup: false,
      };
    }
    const p = petugasWithWa.find((item) => item.id === selectedPetugasId);
    if (p) {
      return {
        nama: p.nama,
        phone: p.noTelepon || "",
        isGroup: false,
      };
    }
    return {
      nama: "Petugas Lapangan",
      phone: "",
      isGroup: false,
    };
  }, [targetType, groupJid, customName, customPhone, petugasWithWa, selectedPetugasId]);

  const previewPesan = useMemo(() => {
    if (!order) return "";
    const origin = typeof window !== "undefined" ? window.location.origin : "https://upsheru.com";
    const armadaObj =
      kendaraanList.find((k) => k.id === Number(selectedKendaraanId)) || order.kendaraan;
    const armadaLabel = armadaObj
      ? `${armadaObj.nama}${armadaObj.platNomor ? ` (${armadaObj.platNomor})` : ""}`
      : null;

    const fotoUrl = order.fotoSampah
      ? order.fotoSampah.startsWith("http")
        ? order.fotoSampah
        : `${origin}${order.fotoSampah}`
      : null;

    return buildPickupForwardMessage({
      noOrder: order.noOrder,
      targetName: currentTarget.nama,
      kategoriNama: order.kategoriPickup?.nama || "Pickup Sampah",
      estimasiMuatan: order.estimasiMuatan,
      tanggalJemput: order.tanggalJemput,
      waktuJemput: order.waktuJemput,
      namaPemesan: order.namaPemesan,
      noTeleponPemesan: order.noTelepon,
      alamat: order.alamat,
      patokan: order.patokan,
      kelurahan: order.kelurahan,
      kecamatan: order.kecamatan,
      latitude: order.latitude,
      longitude: order.longitude,
      fotoSampahUrl: fotoUrl,
      estimasiBiaya: order.estimasiBiaya,
      biayaFinal: order.biayaFinal,
      metodeBayar: order.metodeBayar,
      metodeBayarAktual: order.metodeBayarAktual,
      statusBayar: order.statusBayar,
      armadaLabel,
      catatanAdmin: catatanAdmin.trim() || null,
      driverAppUrl: `${origin}/m/pickup`,
      trackingUrl: `${origin}/pickup/order/${encodeURIComponent(order.noOrder)}`,
    }).pesan;
  }, [order, currentTarget.nama, selectedKendaraanId, kendaraanList, catatanAdmin]);

  if (!order) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(previewPesan);
      setCopied(true);
      showToast("Detail pesanan disalin ke clipboard", "success");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast("Gagal menyalin teks", "error");
    }
  };

  const dispatchForward = async (sendViaGateway: boolean) => {
    if (!currentTarget.phone) {
      showToast("Nomor / ID WhatsApp tujuan belum diisi", "error");
      return;
    }
    if (targetType === "grup") {
      try {
        localStorage.setItem("pickup_wa_group_jid", groupJid.trim());
      } catch {
        // ignore
      }
    }

    setSending(true);
    try {
      const res = await fetch(`/api/admin/pickup/orders/${order.id}/teruskan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetPhone: currentTarget.phone,
          targetName: currentTarget.nama,
          catatanAdmin: catatanAdmin.trim() || undefined,
          sendViaGateway,
          autoAssignStatus,
          notifyCustomer,
          petugasId:
            targetType === "petugas" && selectedPetugasId ? Number(selectedPetugasId) : undefined,
          kendaraanId: selectedKendaraanId ? Number(selectedKendaraanId) : undefined,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.ok) {
        showToast(json.error || "Gagal meneruskan detail pesanan", "error");
        return;
      }

      if (!sendViaGateway) {
        if (json.linkWaMe) {
          window.open(json.linkWaMe, "_blank", "noopener,noreferrer");
          showToast(`Disposisi dibuka di WhatsApp untuk ${currentTarget.nama}`, "success");
        } else {
          showToast("Nomor WhatsApp tujuan tidak valid untuk tautan wa.me", "error");
          return;
        }
      } else {
        showToast(
          json.statusGateway === "terkirim"
            ? `Detail pesanan berhasil diteruskan ke ${currentTarget.nama}!`
            : `Disposisi tersimpan (Gateway: ${json.statusGateway}${
                json.gatewayError ? ` — ${json.gatewayError}` : ""
              })`,
          json.statusGateway === "gagal" ? "warning" : "success"
        );
      }

      onSuccess();
      onClose();
    } catch {
      showToast("Gagal menghubungi server", "error");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl max-w-2xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-950/60 shrink-0">
          <div>
            <span className="text-[10px] font-mono font-black text-teal-600 dark:text-teal-400 block">
              DISPOSISI PICKUP • {order.noOrder}
            </span>
            <h3 className="text-base font-black text-slate-900 dark:text-white">
              Teruskan Detail Pesanan ke Driver / Tim
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4 text-xs">
          {/* Target Selector */}
          <div>
            <label className="block font-bold text-slate-700 dark:text-zinc-300 mb-2">
              Tujuan Pengiriman Detail Order
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-3">
              <button
                type="button"
                onClick={() => setTargetType("petugas")}
                className={`p-3 rounded-xl border text-left transition-all ${
                  targetType === "petugas"
                    ? "border-teal-600 bg-teal-50/70 dark:bg-teal-950/40 text-teal-950 dark:text-teal-200 font-bold"
                    : "border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300"
                }`}
              >
                <div className="text-xs font-bold">Petugas / Driver</div>
                <div className="text-[10px] opacity-75 font-normal">Japri WA + auto-assign</div>
              </button>

              <button
                type="button"
                onClick={() => setTargetType("grup")}
                className={`p-3 rounded-xl border text-left transition-all ${
                  targetType === "grup"
                    ? "border-teal-600 bg-teal-50/70 dark:bg-teal-950/40 text-teal-950 dark:text-teal-200 font-bold"
                    : "border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300"
                }`}
              >
                <div className="text-xs font-bold">Grup WA Armada</div>
                <div className="text-[10px] opacity-75 font-normal">Broadcast tim lapangan</div>
              </button>

              <button
                type="button"
                onClick={() => setTargetType("custom")}
                className={`p-3 rounded-xl border text-left transition-all ${
                  targetType === "custom"
                    ? "border-teal-600 bg-teal-50/70 dark:bg-teal-950/40 text-teal-950 dark:text-teal-200 font-bold"
                    : "border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300"
                }`}
              >
                <div className="text-xs font-bold">Nomor Kustom</div>
                <div className="text-[10px] opacity-75 font-normal">Driver cadangan / mitra</div>
              </button>
            </div>

            {targetType === "petugas" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={selectedPetugasId}
                  onChange={(e) => {
                    const pid = e.target.value ? Number(e.target.value) : "";
                    setSelectedPetugasId(pid);
                    if (pid && !selectedKendaraanId) {
                      const matched = kendaraanList.find((k) => k.petugas?.id === pid);
                      if (matched) setSelectedKendaraanId(matched.id);
                    }
                  }}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 font-semibold text-slate-900 dark:text-white"
                >
                  <option value="">-- Pilih Petugas Ber-WA --</option>
                  {petugasWithWa.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nama} ({p.noTelepon})
                    </option>
                  ))}
                </select>

                <select
                  value={selectedKendaraanId}
                  onChange={(e) =>
                    setSelectedKendaraanId(e.target.value ? Number(e.target.value) : "")
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-white"
                >
                  <option value="">-- Armada (Opsional) --</option>
                  {kendaraanList.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.platNomor || k.nama} - {k.nama}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {targetType === "grup" && (
              <input
                type="text"
                value={groupJid}
                onChange={(e) => setGroupJid(e.target.value)}
                placeholder="ID Grup WhatsApp (mis. 120363xxxx@g.us)"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 font-mono text-xs text-slate-900 dark:text-white"
              />
            )}

            {targetType === "custom" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="Nama Driver / Penerima"
                  className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-white"
                />
                <input
                  type="text"
                  value={customPhone}
                  onChange={(e) => setCustomPhone(e.target.value)}
                  placeholder="No WhatsApp (08xxx / 628xxx)"
                  className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 font-mono text-slate-900 dark:text-white"
                />
              </div>
            )}
          </div>

          {/* Admin Note */}
          <div>
            <label className="block font-bold text-slate-700 dark:text-zinc-300 mb-1">
              Instruksi Tambahan untuk Supir (Opsional)
            </label>
            <input
              type="text"
              value={catatanAdmin}
              onChange={(e) => setCatatanAdmin(e.target.value)}
              placeholder="Contoh: Masuk lewat portal utara, bawa karung tambahan, tagih COD sesuai nota..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-white"
            />
          </div>

          {/* Automation Checkboxes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950 cursor-pointer">
              <input
                type="checkbox"
                checked={autoAssignStatus}
                onChange={(e) => setAutoAssignStatus(e.target.checked)}
                className="w-4 h-4 rounded text-teal-600"
              />
              <span className="text-[11px] font-semibold text-slate-700 dark:text-zinc-300">
                Otomatis ubah status ke <b>Ditugaskan</b>
              </span>
            </label>

            <label className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950 cursor-pointer">
              <input
                type="checkbox"
                checked={notifyCustomer}
                onChange={(e) => setNotifyCustomer(e.target.checked)}
                className="w-4 h-4 rounded text-teal-600"
              />
              <span className="text-[11px] font-semibold text-slate-700 dark:text-zinc-300">
                Kirim info driver ke WA Pemesan juga
              </span>
            </label>
          </div>

          {/* Live WhatsApp Preview */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="font-bold text-slate-700 dark:text-zinc-300">
                Pratinjau Pesan Detail Pesanan ({currentTarget.nama})
              </span>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-teal-700 dark:text-teal-400 hover:underline"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? "Tersalin" : "Salin Teks"}</span>
              </button>
            </div>
            <div className="bg-[#E5DDD5] dark:bg-zinc-950 p-3 rounded-xl border border-slate-300/80 dark:border-zinc-800">
              <div className="bg-[#DCF8C6] dark:bg-emerald-950/60 p-3 rounded-lg text-[11px] font-mono text-slate-800 dark:text-emerald-200 whitespace-pre-wrap max-h-56 overflow-y-auto border border-[#c4e8aa] dark:border-emerald-800 leading-relaxed">
                {previewPesan}
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-100 dark:border-zinc-800 bg-slate-50/80 dark:bg-zinc-950/80 shrink-0 flex flex-col sm:flex-row items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 text-xs font-bold"
          >
            Batal
          </button>

          {!currentTarget.isGroup && (
            <button
              type="button"
              disabled={sending}
              onClick={() => dispatchForward(false)}
              className="w-full sm:w-auto px-4 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-emerald-600 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-zinc-800 text-xs font-bold"
            >
              Buka di WhatsApp (wa.me)
            </button>
          )}

          <button
            type="button"
            disabled={sending}
            onClick={() => dispatchForward(true)}
            className="w-full sm:w-auto px-5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50 active:scale-95 transition-all"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{sending ? "Mengirim..." : "Kirim Otomatis (Gateway)"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
