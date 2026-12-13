#!/usr/bin/env node
// Read-only aggregate planner. Never opens source media or writes migration data.
// It deliberately performs no copy, cutover, object creation, or deletion.
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';

export function plan(records) {
  if (!Array.isArray(records)) throw new Error('manifest must be an array');
  const result = { total: records.length, ready: 0, quarantine: 0, duplicate: 0, checksumMissing: 0 };
  // A source ID identifies one archive object across the entire manifest.
  // Preflight every claim: a later conflicting owner or digest must invalidate
  // earlier rows too, even when the conflicting claim is incomplete.
  const claims = new Map();
  const disputed = new Set();
  for (const row of records) {
    if (typeof row?.sourceId !== 'string') continue;
    const claim = JSON.stringify([row.tenant, row.resourceType, row.resourceId, row.sha256]);
    if (claims.has(row.sourceId) && claims.get(row.sourceId) !== claim) disputed.add(row.sourceId);
    claims.set(row.sourceId, claim);
  }
  const seen = new Set();
  for (const row of records) {
    if (!row || typeof row !== 'object') { result.quarantine++; continue; }
    const { tenant, resourceType, resourceId, sourceId, sha256 } = row;
    if (![tenant, resourceType, resourceId, sourceId].every(v => typeof v === 'string' && v.trim())) { result.quarantine++; continue; }
    if (typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(sha256)) { result.checksumMissing++; result.quarantine++; continue; }
    if (disputed.has(sourceId)) { result.quarantine++; continue; }
    const identity = createHash('sha256').update(JSON.stringify([tenant, resourceType, resourceId, sourceId])).digest('hex');
    if (seen.has(identity)) { result.duplicate++; result.quarantine++; continue; }
    seen.add(identity); result.ready++;
  }
  return result;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) {
  if (process.argv.length !== 4 || process.argv[2] !== '--manifest') {
    console.error('Usage: node scripts/private-media-dry-run.mjs --manifest <local-json>');
    process.exitCode = 2;
  } else {
    try {
      const records = JSON.parse(await readFile(process.argv[3], 'utf8'));
      console.log(JSON.stringify(plan(records)));
    } catch {
      console.error('Invalid or unreadable manifest');
      process.exitCode = 1;
    }
  }
}
