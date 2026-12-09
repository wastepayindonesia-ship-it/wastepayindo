'use client';

// Passthrough wrapper: importing Next.js private internal
// `next/dist/shared/lib/app-router-context.shared-runtime` breaks
// Vercel serverless SSR lambdas on Next.js 16 (`MODULE_NOT_FOUND`).
export function FrozenRouter({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
