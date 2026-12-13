import { describe, expect, it } from 'vitest';
import { plan } from '../scripts/private-media-dry-run.mjs';

describe('read-only media dry-run planner', () => {
  it('counts synthetic mapped, duplicate and incomplete records deterministically', () => {
    const row = { tenant: 'synthetic-a', resourceType: 'customer', resourceId: '1', sourceId: 'test-1', sha256: 'a'.repeat(64) };
    const input = [row, { ...row }, { ...row, sourceId: 'test-2', sha256: '' }, { tenant: 'synthetic-a' }];
    const expected = { total: 4, ready: 1, quarantine: 3, duplicate: 1, checksumMissing: 1 };
    expect(plan(input)).toEqual(expected);
    expect(plan(input)).toEqual(expected);
  });
  it.each([{ tenant: 'synthetic-b' }, { resourceId: '2' }, { sha256: 'b'.repeat(64) }, { resourceId: '' }])('quarantines every conflicting source claim in either order', change => {
    const row = { tenant: 'synthetic-a', resourceType: 'customer', resourceId: '1', sourceId: 'archive-1', sha256: 'a'.repeat(64) };
    const rows = [row, { ...row, ...change }];
    for (const input of [rows, [...rows].reverse()]) {
      expect(plan(input)).toMatchObject({ total: 2, ready: 0, quarantine: 2 });
    }
  });
  it('rejects non-array input', () => expect(() => plan({})).toThrow());
});
