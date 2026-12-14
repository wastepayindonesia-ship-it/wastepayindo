import "@/lib/server-only-guard";
import type { Prisma } from "@prisma/client";
import { corePrisma, runtimePrisma } from "@/lib/db/clients";
import { requireTenantContext, resolveTenantByIdWithDbFallback } from "./context-service";
import { withAuthorizedTenant } from "./rls-client";
import type { TenantRequestContext } from "./types";
import type { Role } from "@/lib/rbac";

/**
 * Jembatan route → transaksi terotorisasi (D3).
 *
 * ## Masalah yang diselesaikan
 *
 * `requireTenantContext()` memverifikasi sesi, membership, role, dan estate —
 * tetapi tidak membungkus query dalam transaksi ber-`app.current_tenant_id`.
 * Akibatnya, setelah RLS fail-closed dipasang, query route akan mengembalikan
 * **0 baris** (bukan error), dan aplikasi tampak "kosong" padahal sebenarnya
 * diblokir.
 *
 * Helper ini menyatukan keduanya sehingga route tidak dapat lupa:
 *
 * ```ts
 * const result = await withTenantRequest(request, "petugas", async (tx, ctx) =>
 *   tx.pelanggan.findMany({ where: { tenantId: ctx.tenantId } })
 * );
 * if (!result.ok) return result.response;
 * return NextResponse.json(result.data);
 * ```
 *
 * ## Kontrak
 *
 * - Konteks berasal dari otorisasi, **bukan** dari body/query/header.
 * - `tenantId` kosong → `withAuthorizedTenant` melempar (fail-closed).
 * - `estateId` diteruskan hanya bila `estateScope === "single_estate"`.
 * - Callback menerima `tx`; memakai `prisma` global di dalam callback adalah
 *   bug (dikunci oleh `tests/architecture-db-access.test.ts` pada modul ini).
 * - Host core (platform) memakai `corePrisma`, tetapi tetap di dalam transaksi
 *   ber-RLS untuk tenant target eksplisit. Tidak ada `app.is_superadmin`.
 */
export type TenantRequestResult<T> =
  | { ok: true; data: T; context: TenantRequestContext }
  | { ok: false; response: Response };

function jsonResponse(status: number, error: string, message: string): Response {
  return new Response(JSON.stringify({ error, message }), {
    status,
    headers: { "content-type": "application/json" },
  });
}

/**
 * Parameter `tenantId` yang boleh datang dari klien HANYA untuk superadmin di
 * host platform (core). Nilai ini adalah **target pilihan**, bukan bukti
 * kepemilikan: ia harus cocok dengan baris `Tenant` yang sah dan tetap
 * dieksekusi di dalam transaksi ber-konteks tenant tersebut.
 */
function readExplicitTargetTenant(request: Request): string | null {
  const url = new URL(request.url);
  const raw =
    url.searchParams.get("tenantId") ||
    url.searchParams.get("tenantSlug") ||
    request.headers.get("x-target-tenant");
  const clean = raw?.trim();
  return clean ? clean : null;
}

/**
 * Eksekusi pekerjaan pada konteks yang SUDAH diotorisasi.
 *
 * Dipakai oleh `withTenantRequest`/`withPlatformTenantRequest`, dan dapat
 * dipakai langsung oleh route yang sudah memanggil `requireTenantContext`
 * untuk keperluan lain (mis. cek `isCore` lebih awal) agar tidak terjadi
 * resolusi otorisasi ganda.
 */
export async function withTenantRequestContext<T>(
  request: Request,
  context: TenantRequestContext,
  work: (tx: Prisma.TransactionClient, context: TenantRequestContext) => Promise<T>
): Promise<TenantRequestResult<T>> {
  if (context.isCore) {
    const target = readExplicitTargetTenant(request);
    if (!target) {
      return {
        ok: false,
        response: jsonResponse(
          403,
          "Forbidden",
          "Superadmin wajib menentukan tenant target secara eksplisit (?tenantId=) sebelum mengakses data tenant."
        ),
      };
    }

    const tenant = await resolveTenantByIdWithDbFallback(target);
    if (!tenant) {
      return {
        ok: false,
        response: jsonResponse(404, "Not Found", "Tenant target tidak ditemukan."),
      };
    }

    const scoped: TenantRequestContext = { ...context, tenantId: tenant.id, tenant };
    const data = await withAuthorizedTenant({ tenantId: tenant.id }, (tx) => work(tx, scoped), corePrisma);
    return { ok: true, data, context: scoped };
  }

  const scopedPrincipal = context.role === 'operasional' || context.role === 'pelanggan';
  if ((context.role === 'operasional' && (context.estateScope !== 'single_estate' || !Number.isSafeInteger(context.estateId) || context.estateId! <= 0)) ||
      (context.role === 'pelanggan' && (!Number.isSafeInteger(context.user.customerId) || context.user.customerId! <= 0))) {
    return { ok: false, response: jsonResponse(403, 'Forbidden', 'Principal resource binding wajib tersedia.') };
  }

  // Hanya estate-scope eksplisit yang boleh membatasi; `deny`/`tenant_all` tidak
  // mengisi estateId (lihat deriveEstateScope di context-service).
  const estateId = context.estateScope === "single_estate" ? context.estateId : null;

  const data = await withAuthorizedTenant(
    { tenantId: context.tenantId, estateId, actorId: context.user.id, actorRole: context.role, customerId: context.user.customerId },
    async (tx) => {
      if (scopedPrincipal) {
        await tx.$executeRaw`SELECT set_config('app.actor_role', ${context.role}, true)`;
        await tx.$executeRaw`SELECT set_config('app.actor_customer_id', ${context.role === 'pelanggan' ? String(context.user.customerId) : ''}, true)`;
      }
      return work(tx, context);
    },
    runtimePrisma
  );
  return { ok: true, data, context };
}

export async function withTenantRequest<T>(
  request: Request,
  minRole: Role,
  work: (tx: Prisma.TransactionClient, context: TenantRequestContext) => Promise<T>
): Promise<TenantRequestResult<T>> {
  const ctxResult = await requireTenantContext(request, minRole);
  if (!ctxResult.success) {
    return { ok: false, response: ctxResult.response };
  }
  return withTenantRequestContext(request, ctxResult.context, work);
}

/**
 * Operasi lintas tenant milik platform pada host core (mis. inspeksi superadmin).
 *
 * Kontrak keamanan (D3.6):
 *  - Hanya `superadmin` yang boleh memakainya.
 *  - Tenant target **wajib eksplisit** (`?tenantId=` / `x-target-tenant`); tidak
 *    ada inferensi dari baris data maupun fallback ke tenant pilot.
 *  - Tenant target harus ada pada tabel `Tenant` (dibaca lewat identity client).
 *  - Eksekusi memakai client `core` DI DALAM transaksi ber-RLS untuk tenant
 *    tersebut — bukan BYPASSRLS, bukan `app.is_superadmin`.
 *  - Host non-core ditolak: jalur tenant biasa wajib memakai `withTenantRequest`.
 */
export async function withPlatformTenantRequest<T>(
  request: Request,
  work: (tx: Prisma.TransactionClient, context: TenantRequestContext) => Promise<T>
): Promise<TenantRequestResult<T>> {
  const ctxResult = await requireTenantContext(request, "superadmin");
  if (!ctxResult.success) {
    return { ok: false, response: ctxResult.response };
  }

  if (!ctxResult.context.isCore) {
    return {
      ok: false,
      response: jsonResponse(
        403,
        "Forbidden",
        "Operasi platform hanya tersedia pada host core dengan tenant target eksplisit."
      ),
    };
  }

  return withTenantRequestContext(request, ctxResult.context, work);
}

/**
 * Jalankan pekerjaan lintas tenant pada client core (operasi platform).
 *
 * Tidak memakai GUC `app.is_superadmin` (bypass yang dapat diaktifkan sendiri).
 * Setiap pekerjaan tenant tetap memakai `withAuthorizedTenant`.
 */
export async function withCoreRequest<T>(
  request: Request,
  work: (context: TenantRequestContext) => Promise<T>
): Promise<TenantRequestResult<T>> {
  const ctxResult = await requireTenantContext(request, "superadmin");
  if (!ctxResult.success) {
    return { ok: false, response: ctxResult.response };
  }
  const data = await work(ctxResult.context);
  return { ok: true, data, context: ctxResult.context };
}
