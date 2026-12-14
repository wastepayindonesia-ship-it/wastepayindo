# WastePay — actual application source, locked data plane

This branch contains the actual Next.js application, not just the earlier audit bootstrap. It is intentionally **not an activated real-data runtime**. Existing GitHub, protected Vercel Preview and Supabase are reused; nothing here creates a hosted project, database or demo account.

## Initial protected publication

- Deploy with `WASTEPAY_DEPLOYMENT_MODE=application-shell`, `VERCEL_ENV=preview` and `NEXT_PUBLIC_APPLICATION_LOCKED=true`.
- `/login` renders the real application UI with an explicit activation lock. Six real workspace implementations are present; there are no mock authenticated identities or fabricated live records.
- Database pools reject the source-publication mode. Data APIs, Server Actions, payments, provider callbacks, messages and automated jobs remain closed.
- Do not deploy a dirty working directory. Review all reachable Git history and build an archive of the reviewed revision.

## Existing-database cutover

The separate engineering cutover package is **not yet approval-ready**. Hosted execution requires consolidated owner approval after independent review, independently recoverable backups/key custody, storage recovery verification, shared-consumer impact review and identity disposition. Never use owner/BYPASSRLS credentials as application credentials or copy their URL into role-specific variables.

After an approved cutover, read-only deployment requires all contract flags, a database policy receipt and successful metadata-only pool admission. Admission rejects privileged/owning roles, cross-purpose memberships and a wrong role lane before application queries receive the connection. This is not permission to enable money operations, notifications, jobs or legacy endpoints.

## Privacy boundary

Private staff/device/source mappings remain outside Git in tenant-bound operator configuration. Sensitive media, databases, local backups, keys and operational datasets are not included. The historical binary logo is not published; its public SVG branding counterpart is used. Exact-blob contact reviews cover public business UI contacts, explicit example inputs and dependency metadata only; they cannot waive credential/key, binary or restricted-path findings. These scans do not replace independent privacy/security review.

## Local verification

Use the lockfile (`npm ci`). Prisma client generation does not connect or migrate. Run `npm test`, `npm run typecheck`, `npm run lint` and `npm run build` on the reviewed archive. Built-in Node scaffold invariants are separate: `node --test tests/*.test.mjs`.

Production promotion, main merge and VPS provisioning remain outside this checkpoint. MT-ADMIN/D3.2/D3.3 and owner-authenticated browser acceptance are not declared complete.
