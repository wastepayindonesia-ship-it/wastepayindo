"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

export interface EmbrixRedirectNoticeProps {
  to: string;
  icon: string;
  stage: string;
  title: string;
  description: string;
  ctaLabel: string;
}

/**
 * Komponen redirect terpadu berdesain Embrix untuk rute turunan yang telah
 * digabung ke halaman induk bertab.
 */
export default function EmbrixRedirectNotice({
  to,
  icon,
  stage,
  title,
  description,
  ctaLabel,
}: EmbrixRedirectNoticeProps) {
  const router = useRouter();

  useEffect(() => {
    router.replace(to);
  }, [router, to]);

  return (
    <div className="em-page min-h-[60vh] flex items-center justify-center">
      <div className="em-card max-w-md w-full text-center space-y-4">
        <span className="em-pill mx-auto">
          <span className="em-pill-dot" />
          {stage}
        </span>
        <div className="w-12 h-12 rounded-2xl bg-[var(--em-accent-soft)] text-[var(--em-accent-text)] flex items-center justify-center text-xl mx-auto">
          {icon}
        </div>
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-[var(--em-ink)]">{title}</h2>
          <p className="text-xs text-[var(--em-muted)] leading-relaxed">{description}</p>
        </div>
        <div className="pt-1">
          <Link href={to} className="em-btn em-btn-primary">
            <span>{ctaLabel}</span>
            <span aria-hidden="true">&rarr;</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
