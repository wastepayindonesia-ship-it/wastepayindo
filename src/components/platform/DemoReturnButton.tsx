'use client';

import { useState } from 'react';

export function DemoReturnButton() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleReturn() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/platform/demo-return', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setError(body?.error || 'Gagal kembali ke Superadmin.');
        setLoading(false);
        return;
      }
      window.location.assign('/platform/demo-access');
    } catch {
      setError('Gagal menghubungi server.');
      setLoading(false);
    }
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={handleReturn}
        disabled={loading}
        className="rounded-lg bg-[#131211] px-3 py-1.5 text-[11px] font-bold text-[#f3f2f1] transition-opacity hover:opacity-90 disabled:opacity-60"
      >
        {loading ? 'Kembali…' : 'Kembali ke Superadmin'}
      </button>
      {error ? <span className="text-[11px] font-semibold text-rose-200">{error}</span> : null}
    </span>
  );
}
