"use client";

import { useState, useEffect } from "react";

type User = {
  id: number;
  email: string;
  nama: string;
  role: string;
  tenantId?: string | null;
  preview?: boolean;
};

/** The HttpOnly session cookie is the browser/WebView authority. Plaintext
 * bearer backups in localStorage are retired; expired cookies require login. */
export function useUser() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    async function fetchUser() {
      try {
        try {
          localStorage.removeItem('wp_mobile_token');
          localStorage.removeItem('wp_mobile_user');
        } catch { /* Storage denial must not prevent cookie authentication. */ }
        const response = await fetch('/api/auth/me', { signal: controller.signal, cache: 'no-store' });
        if (response.ok) {
          const identity: Partial<User> | null = await response.json();
          if (!controller.signal.aborted && identity && Number.isSafeInteger(identity.id) &&
              typeof identity.email === 'string' && typeof identity.nama === 'string' &&
              typeof identity.role === 'string') {
            setUser({
              id: identity.id!,
              email: identity.email,
              nama: identity.nama,
              role: identity.role,
              tenantId: typeof identity.tenantId === 'string' ? identity.tenantId : null,
              preview: identity.preview === true,
            });
          }
        }
      } catch {
        // An absent/expired session or aborted request never restores a bearer.
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void fetchUser();
    return () => controller.abort();
  }, []);
  return { user, loading };
}
