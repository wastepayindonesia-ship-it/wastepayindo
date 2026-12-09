"use client";

import { useEffect, useMemo, useState } from "react";
import { Receipt, CreditCard, Users } from "lucide-react";
import { formatRupiah } from "@/lib/utils";
import type { EmbrixTagihanItem } from "./EmbrixInvoiceDrawer";

const HUES = [
  "var(--em-h-peach)",
  "var(--em-h-moss)",
  "var(--em-h-teal)",
  "var(--em-h-sky)",
  "var(--em-h-sand)",
  "var(--em-h-clay)",
];

function getHue(seed: number) {
  return HUES[Math.abs(seed) % HUES.length];
}

function getInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

interface EmbrixClientsGridProps {
  tagihan: EmbrixTagihanItem[];
  searchQuery: string;
  onFilterByClient: (kodeOrNama: string) => void;
  onBayarTagihan: (t: EmbrixTagihanItem) => void;
}

export default function EmbrixClientsGrid({
  tagihan,
  searchQuery,
  onFilterByClient,
  onBayarTagihan,
}: EmbrixClientsGridProps) {
  const [nowMs, setNowMs] = useState<number>(0);

  useEffect(() => {
    setNowMs(Date.now());
  }, []);

  const groupedClients = useMemo(() => {
    const map = new Map<
      number,
      {
        pelanggan: EmbrixTagihanItem["pelanggan"];
        invoices: EmbrixTagihanItem[];
        paidTotal: number;
        waitingTotal: number;
        hasOverdue: boolean;
        firstUnpaid: EmbrixTagihanItem | null;
      }
    >();

    for (const t of tagihan) {
      const pid = t.pelanggan.id;
      let entry = map.get(pid);
      if (!entry) {
        entry = {
          pelanggan: t.pelanggan,
          invoices: [],
          paidTotal: 0,
          waitingTotal: 0,
          hasOverdue: false,
          firstUnpaid: null,
        };
        map.set(pid, entry);
      }
      entry.invoices.push(t);
      const total = t.jumlah + (t.denda || 0);
      if (t.status === "lunas") {
        entry.paidTotal += total;
      } else {
        entry.waitingTotal += total;
        if (!entry.firstUnpaid) entry.firstUnpaid = t;
        const dueMs = new Date(t.jatuhTempo).getTime();
        if (t.status === "tunggakan" || (nowMs > 0 && Number.isFinite(dueMs) && dueMs < nowMs)) {
          entry.hasOverdue = true;
        }
      }
    }

    const q = searchQuery.trim().toLowerCase();
    return Array.from(map.values()).filter((item) => {
      if (!q) return true;
      return (
        item.pelanggan.nama.toLowerCase().includes(q) ||
        (item.pelanggan.kodePelanggan || "").toLowerCase().includes(q) ||
        (item.pelanggan.noTelepon || "").toLowerCase().includes(q) ||
        (item.pelanggan.kelurahan?.nama || "").toLowerCase().includes(q)
      );
    });
  }, [tagihan, searchQuery, nowMs]);

  if (groupedClients.length === 0) {
    return (
      <div className="em-card text-center py-12">
        <div className="w-12 h-12 rounded-2xl bg-[var(--em-card-2)] mx-auto flex items-center justify-center text-[var(--em-muted)] mb-3">
          <Users className="w-5 h-5" />
        </div>
        <div className="font-semibold text-[var(--em-ink)]">Tidak ada pelanggan ditemukan</div>
        <p className="text-xs text-[var(--em-muted)] mt-1">
          Ubah kata kunci pencarian atau filter periode di atas.
        </p>
      </div>
    );
  }

  return (
    <div className="em-clients">
      {groupedClients.map((c) => {
        const areaText =
          [c.pelanggan.kelurahan?.nama, c.pelanggan.wilayah?.zona?.nama || c.pelanggan.wilayah?.nama]
            .filter(Boolean)
            .join(" · ") || "Umum";
        return (
          <article key={c.pelanggan.id} className="em-card flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-3">
                <span
                  className="em-client-mark"
                  style={{ background: getHue(c.pelanggan.id) }}
                >
                  {getInitials(c.pelanggan.nama)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-sm text-[var(--em-ink)] truncate">
                    {c.pelanggan.nama}
                  </div>
                  <div className="text-xs text-[var(--em-muted)] truncate mt-0.5">
                    {c.pelanggan.kodePelanggan || "—"} · {areaText}
                  </div>
                </div>
              </div>

              <dl className="grid grid-cols-2 gap-3 my-4 pt-3 border-t border-[var(--em-line)] text-xs">
                <div>
                  <dt className="text-[var(--em-muted)] text-[11px] font-medium">Sudah Dibayar</dt>
                  <dd className="font-bold text-sm text-[var(--em-ink)] tabular-nums mt-0.5">
                    {c.paidTotal > 0 ? formatRupiah(c.paidTotal) : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--em-muted)] text-[11px] font-medium">Menunggu</dt>
                  <dd
                    className="font-bold text-sm tabular-nums mt-0.5"
                    style={{
                      color: c.hasOverdue ? "var(--em-bad)" : "var(--em-ink)",
                    }}
                  >
                    {c.waitingTotal > 0 ? formatRupiah(c.waitingTotal) : "—"}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--em-line)]">
              <span className="text-xs text-[var(--em-muted)] flex-1 min-w-[120px]">
                {c.invoices.length} tagihan
                {c.hasOverdue ? " · ada tunggakan" : ""}
              </span>
              <button
                type="button"
                onClick={() => onFilterByClient(c.pelanggan.kodePelanggan || c.pelanggan.nama)}
                className="em-btn em-btn-sm"
              >
                <Receipt className="w-3.5 h-3.5" />
                <span>Tagihan</span>
              </button>
              {c.firstUnpaid && (
                <button
                  type="button"
                  onClick={() => onBayarTagihan(c.firstUnpaid!)}
                  className="em-btn em-btn-sm em-btn-primary"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>Bayar</span>
                </button>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
