"use client";
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';

async function solve(challenge: string, username: string, password: string) {
  const enc = new TextEncoder();
  const deadline = Date.now() + 110000;
  for (let base = 0; Date.now() < deadline && base < 4000000; base += 48) {
    const answers = await Promise.all(Array.from({ length: 48 }, (_, i) =>
      crypto.subtle.digest('SHA-256', enc.encode(JSON.stringify([challenge, username, password, base + i])))));
    const i = answers.findIndex(d => { const s = new Uint8Array(d); return s[0] === 0 && (s[1] & 0xfe) === 0; });
    if (i >= 0) return base + i;
  }
  throw new Error('challenge timeout');
}
export function DemoLogin() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (busy) return;
    const form = e.currentTarget, fields = new FormData(form);
    const username = String(fields.get('username') ?? ''), password = String(fields.get('password') ?? '');
    setBusy(true); setError('');
    try {
      const r = await fetch('/api/demo/challenge', { cache: 'no-store' });
      if (!r.ok) throw new Error();
      const { challenge } = await r.json();
      const work = await solve(challenge, username, password);
      const a = await fetch('/api/demo/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ challenge, username, password, work }) });
      if (!a.ok) throw new Error();
      const { path } = await a.json();
      if (typeof path !== 'string' || !/^\/(platform|mitra-dashboard|operasional|kasir|driver|portal)$/.test(path)) throw new Error();
      window.location.replace(path);
    } catch { setError('Tidak dapat masuk. Periksa kredensial demo lalu coba lagi.'); }
    finally { setBusy(false); }
  }
  return <Card className="mx-auto max-w-md">
    <CardHeader><h1 className="text-2xl font-bold">Masuk ke WastePay Demo</h1>
      <p className="text-sm">Gunakan akun fiksi yang disediakan pemilik. Jangan masukkan akun nyata.</p></CardHeader>
    <CardContent><form method="post" className="space-y-4" onSubmit={submit} aria-busy={busy}>
      <label className="block text-sm font-semibold">Nama pengguna demo
        <input name="username" autoComplete="username" required maxLength={48} disabled={busy} className="mt-1 block min-h-11 w-full rounded-lg border border-slate-400 bg-transparent px-3" />
      </label>
      <label className="block text-sm font-semibold">Kata sandi demo
        <input type="password" name="password" autoComplete="current-password" required maxLength={128} disabled={busy} className="mt-1 block min-h-11 w-full rounded-lg border border-slate-400 bg-transparent px-3" />
      </label>
      {error && <p role="alert" className="text-sm font-semibold text-rose-700 dark:text-rose-300">{error}</p>}
      <Button className="w-full min-h-11" disabled={busy}>{busy ? 'Memeriksa keamanan dan masuk…' : 'Masuk demo'}</Button>
    </form></CardContent>
  </Card>;
}
