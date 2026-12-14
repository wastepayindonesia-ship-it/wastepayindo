import '@/lib/server-only-guard';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

const device = z.object({ phone: z.string().max(32), label: z.string().max(200) }).strict();
const schema = z.object({
  tenantId: z.string().min(1).max(191),
  knownStaffRecord: z.record(z.string().max(32), z.object({ role: z.string().max(40), nama: z.string().max(200), jabatan: z.string().max(200), catatan: z.string().max(2000) }).strict()),
  devices: z.object({ admin: device, petugas: device }).strict(),
  sources: z.array(z.string().max(4096).refine(path.isAbsolute)).max(20),
}).strict();
export type KontrolPrivateConfig = z.infer<typeof schema>;
const empty: KontrolPrivateConfig = { tenantId: '', knownStaffRecord: {}, devices: { admin: { phone: '', label: 'Admin' }, petugas: { phone: '', label: 'Petugas' } }, sources: [] };

/** Operator records are private deployment data, never literals in a JS bundle.
 * No fallback to another tenant, NULL ownership, or public-tree source files.
 */
export function getKontrolPrivateConfig(tenantId: string): KontrolPrivateConfig {
  const file = process.env.WASTEPAY_KONTROL_CONFIG_FILE;
  if (!file) return empty;
  try {
    const real = fs.realpathSync(file);
    const publicRoot = path.resolve('public');
    const inPublic = (p: string) => p === publicRoot || p.startsWith(`${publicRoot}${path.sep}`);
    if (inPublic(real) || fs.statSync(real).size > 256 * 1024) throw new Error('Invalid private configuration');
    const config = schema.parse(JSON.parse(fs.readFileSync(real, 'utf8')));
    if (config.tenantId !== tenantId) return empty;
    for (const source of config.sources) {
      if (inPublic(path.resolve(source)) || (fs.existsSync(source) && inPublic(fs.realpathSync(source)))) throw new Error('Invalid private source');
    }
    return config;
  } catch {
    // Do not return staff values, filenames or schema-validation details to clients.
    throw new Error('Konfigurasi privat kontrol data tidak valid.');
  }
}
