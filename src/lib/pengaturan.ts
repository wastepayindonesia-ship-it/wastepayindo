import { prisma } from "./prisma";

/**
 * Kunci pengaturan bersifat unik global (`Pengaturan.key`), sehingga isolasi tenant
 * dilakukan lewat konvensi suffix `__<tenantId>` (sama seperti `template-pesan`).
 * - Baca: coba kunci ter-scope tenant lebih dulu, lalu fallback ke kunci global.
 * - Tulis: selalu menulis ke kunci ter-scope agar tidak menimpa tenant lain.
 * Tenant pilot (upsheru) tetap memakai kunci global agar data & pembacaan lama
 * (`getPajakDaerahRate()` tanpa tenant pada halaman invoice) tidak berubah.
 */
export function scopedSettingKey(baseKey: string, tenantId?: string | null): string {
  return tenantId ? `${baseKey}__${tenantId}` : baseKey;
}

async function readSetting(baseKey: string, tenantId?: string | null): Promise<string | null> {
  if (tenantId) {
    const scoped = await prisma.pengaturan.findUnique({
      where: { key: scopedSettingKey(baseKey, tenantId) },
    });
    if (scoped && scoped.value !== undefined && scoped.value !== null) return scoped.value;
  }
  const global = await prisma.pengaturan.findUnique({ where: { key: baseKey } });
  if (global && global.value !== undefined && global.value !== null) return global.value;
  return null;
}

export async function getPengaturanNumber(
  key: string,
  defaultValue: number,
  tenantId?: string | null
): Promise<number> {
  try {
    const val = await readSetting(key, tenantId);
    if (val !== null) return parseFloat(val) || defaultValue;
  } catch (e) {
    console.error(e);
  }
  return defaultValue;
}

export async function getPajakDaerahRate(tenantId?: string | null): Promise<number> {
  return getPengaturanNumber("PAJAK_DAERAH_RATE", 0, tenantId);
}

export async function getDendaKeterlambatanRate(tenantId?: string | null): Promise<number> {
  return getPengaturanNumber("DENDA_KETERLAMBATAN_RATE", 0, tenantId);
}

export async function getPengaturanString(
  key: string,
  defaultValue: string,
  tenantId?: string | null
): Promise<string> {
  try {
    const val = await readSetting(key, tenantId);
    if (val !== null) return val;
  } catch (e) {
    console.error(e);
  }
  return defaultValue;
}

export async function setPengaturan(key: string, value: string, tenantId?: string | null) {
  const scopedKey = scopedSettingKey(key, tenantId);
  return prisma.pengaturan.upsert({
    where: { key: scopedKey },
    update: { value, tenantId: tenantId ?? null },
    create: { key: scopedKey, value, tenantId: tenantId ?? null },
  });
}
