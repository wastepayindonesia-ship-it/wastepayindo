"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw, Sparkles } from "lucide-react";

export function DemoModeBadge({ compact = false }: { compact?: boolean }) {
  const isDemo = process.env.NEXT_PUBLIC_WASTEPAY_APP_MODE === "demo";
  const isHostedDemo = process.env.NEXT_PUBLIC_WASTEPAY_DEMO_HOSTED === "true";
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const router = useRouter();

  if (!isDemo) return null;

  async function handleReset() {
    if (resetting) return;
    setResetting(true);
    setResetError(null);
    try {
      const res = await fetch("/api/auth/demo-reset", { method: "POST" });
      if (res.ok) {
        router.refresh();
      } else {
        const body = await res.json().catch(() => ({}));
        setResetError(body.error || body.message || "Reset tidak tersedia pada lingkungan ini.");
      }
    } catch {
      setResetError("Gagal menghubungi endpoint reset demo.");
    } finally {
      setResetting(false);
    }
  }

  return (
    <div className="inline-flex items-center gap-1.5 shrink-0">
      <span
        role="note"
        title="Lingkungan demonstrasi WastePay dengan data sintetis"
        className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold tracking-wide text-amber-800 dark:text-amber-300"
      >
        <Sparkles className="w-3 h-3 shrink-0" />
        <span>{compact ? "DEMO" : "DEMO · SIMULASI"}</span>
      </span>
      {!compact && !isHostedDemo && (
        <button
          type="button"
          onClick={handleReset}
          disabled={resetting}
          title="Kembalikan data simulasi ke kondisi awal"
          className="inline-flex items-center gap-1 rounded-full border border-[var(--em-line)] bg-[var(--em-card-2)] hover:bg-[var(--em-well)] px-2.5 py-1 text-[11px] font-semibold text-[var(--em-ink-2)] transition-colors disabled:opacity-50"
        >
          <RotateCcw className={`w-3 h-3 ${resetting ? "animate-spin" : ""}`} />
          <span>Reset</span>
        </button>
      )}
      {resetError && (
        <span role="alert" className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
          {resetError}
        </span>
      )}
    </div>
  );
}
