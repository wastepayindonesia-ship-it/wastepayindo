import { pathToFileURL } from 'node:url';

/** Run once, never retry an ambiguous financial request. Disabled by default.
 * Scheduling is a separate owner-approved operation after cron locking,
 * reconciliation, authorization and notification egress have been verified.
 * @param {Readonly<Record<string, string | undefined>>} env
 * @param {typeof fetch} request
 */
export async function runBillingJob(env = process.env, request = fetch) {
  if (env.WASTEPAY_BILLING_JOB_ENABLED !== 'yes') return { state: 'disabled', exitCode: 0 };
  if (env.VERCEL_ENV === 'preview' || env.WASTEPAY_DEPLOYMENT_MODE === 'audit') return { state: 'audit-denied', exitCode: 1 };
  const token = env.CRON_SECRET?.trim();
  if (!token || token.length < 32) return { state: 'configuration-denied', exitCode: 1 };
  let url;
  try {
    url = new URL(env.WASTEPAY_JOB_ORIGIN || 'http://wastepay:3000');
    if (!['http:', 'https:'].includes(url.protocol) || !['wastepay', '127.0.0.1', 'localhost'].includes(url.hostname) || url.port !== '3000' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error();
  } catch { return { state: 'configuration-denied', exitCode: 1 }; }
  try {
    const response = await request(new URL('/api/cron/billing', url), { method: 'GET', redirect: 'error',
      headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(120_000),
    });
    await response.body?.cancel();
    return { state: response.ok ? 'completed' : 'http-failed-reconcile', httpStatus: response.status, exitCode: response.ok ? 0 : 1 };
  } catch { return { state: 'ambiguous-reconcile-before-retry', exitCode: 1 }; }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const result = await runBillingJob();
  console.log(JSON.stringify({ job: 'billing', ...result }));
  process.exitCode = result.exitCode;
}
