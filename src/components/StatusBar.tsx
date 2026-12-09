"use client";

import { useEffect, useState } from "react";

export default function StatusBar() {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const waktu = now
    ? now.toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      })
    : "··:··:··";
  const tanggal = now
    ? now.toLocaleDateString("id-ID", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : "";

  return (
    <div className="flex items-center gap-3 text-xs font-medium text-[var(--em-muted)]">
      <span className="hidden lg:inline text-[var(--em-muted)] font-normal">{tanggal}</span>
      <span className="flex items-center gap-2 bg-[var(--em-card-2)] border border-[var(--em-line-2)] px-3 py-1.5 rounded-full text-[var(--em-ink)] text-xs font-semibold tabular-nums">
        <span className="w-1.5 h-1.5 rounded-full bg-[#3fb46a] animate-pulse" />
        {waktu} <span className="text-[10px] text-[var(--em-muted)] font-medium">WIB</span>
      </span>
    </div>
  );
}
