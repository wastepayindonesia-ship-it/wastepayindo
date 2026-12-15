import { createHmac, scrypt, timingSafeEqual } from 'node:crypto';
import { DEMO_ROLES, type DemoRole } from './config';

type Credential = { salt: string; hash: string };
export type DemoKeyConfig = { key: Buffer; credentials: Record<DemoRole, Credential> };

export interface DemoIdentityRecord {
  id: number;
  email: string;
  username: string;
  nama: string;
  role: DemoRole;
  tenantId: string;
  customerId: number | null;
  estateId: number | null;
  petugasId: number | null;
  tokenVersion: number;
  aktif: boolean;
}

export const DEMO_IDENTITIES: Record<DemoRole, DemoIdentityRecord> = {
  superadmin: {
    id: 9001,
    email: 'demo.superadmin@wastepay.demo.invalid',
    username: 'demo.superadmin',
    nama: 'Super Admin Demo (Platform)',
    role: 'superadmin',
    tenantId: 'tenant-core-o2w',
    customerId: null,
    estateId: null,
    petugasId: null,
    tokenVersion: 1,
    aktif: true,
  },
  admin: {
    id: 9002,
    email: 'demo.admin@wastepay.demo.invalid',
    username: 'demo.admin',
    nama: 'Admin Mitra Demo (Hijau Depok)',
    role: 'admin',
    tenantId: 'tenant-pilot-upsheru',
    customerId: null,
    estateId: null,
    petugasId: null,
    tokenVersion: 1,
    aktif: true,
  },
  operasional: {
    id: 9003,
    email: 'demo.operasional@wastepay.demo.invalid',
    username: 'demo.operasional',
    nama: 'Admin Operasional Demo (Cluster Kalibaru)',
    role: 'operasional',
    tenantId: 'tenant-pilot-upsheru',
    customerId: null,
    estateId: 1,
    petugasId: null,
    tokenVersion: 1,
    aktif: true,
  },
  kasir: {
    id: 9004,
    email: 'demo.kasir@wastepay.demo.invalid',
    username: 'demo.kasir',
    nama: 'Kasir Demo (Cluster Kalibaru)',
    role: 'kasir',
    tenantId: 'tenant-pilot-upsheru',
    customerId: null,
    estateId: 1,
    petugasId: null,
    tokenVersion: 1,
    aktif: true,
  },
  petugas: {
    id: 9005,
    email: 'demo.petugas@wastepay.demo.invalid',
    username: 'demo.petugas',
    nama: 'Budi Santoso (Driver Demo)',
    role: 'petugas',
    tenantId: 'tenant-pilot-upsheru',
    customerId: null,
    estateId: 1,
    petugasId: 1,
    tokenVersion: 1,
    aktif: true,
  },
  pelanggan: {
    id: 9006,
    email: 'demo.pelanggan@wastepay.demo.invalid',
    username: 'demo.pelanggan',
    nama: 'Siti Rahma (Warga Demo)',
    role: 'pelanggan',
    tenantId: 'tenant-pilot-upsheru',
    customerId: 1,
    estateId: 1,
    petugasId: null,
    tokenVersion: 1,
    aktif: true,
  },
};

export function findDemoIdentityById(id: number): DemoIdentityRecord | null {
  return Object.values(DEMO_IDENTITIES).find((u) => u.id === id) ?? null;
}

export function findDemoIdentityByUsername(username: string): DemoIdentityRecord | null {
  const clean = username.trim().toLowerCase();
  return (
    Object.values(DEMO_IDENTITIES).find(
      (u) => u.username === clean || u.email.toLowerCase() === clean
    ) ?? null
  );
}

export function loadDemoKeys(env = process.env): DemoKeyConfig | null {
  try {
    const secret = env.WASTEPAY_DEMO_SESSION_SECRET ?? '';
    if (!/^[a-f0-9]{64}$/.test(secret)) return null;
    const credentials: Record<DemoRole, Credential> = JSON.parse(
      env.WASTEPAY_DEMO_PASSWORD_HASHES ?? 'null'
    );
    if (
      !credentials ||
      Object.keys(credentials).length !== DEMO_ROLES.length ||
      DEMO_ROLES.some((role) => {
        const item = credentials[role];
        return (
          !item ||
          typeof item.salt !== 'string' ||
          !/^[a-f0-9]{32}$/.test(item.salt) ||
          typeof item.hash !== 'string' ||
          !/^[a-f0-9]{64}$/.test(item.hash)
        );
      })
    ) {
      return null;
    }
    if (new Set(DEMO_ROLES.map((role) => credentials[role].salt)).size !== DEMO_ROLES.length) {
      return null;
    }
    return { key: Buffer.from(secret, 'hex'), credentials };
  } catch {
    return null;
  }
}

export function demoMac(key: Buffer, value: string): string {
  return createHmac('sha256', key).update(value).digest('base64url');
}

export async function authenticateDemo(
  config: DemoKeyConfig,
  identifier: string,
  password: string
): Promise<DemoIdentityRecord | null> {
  const clean = identifier.trim().toLowerCase();
  const identity = findDemoIdentityByUsername(clean);
  const role: DemoRole = identity?.role ?? 'superadmin';
  const { salt, hash } = config.credentials[role];
  const derived = await new Promise<Buffer>((resolve, reject) => {
    scrypt(
      password,
      Buffer.from(salt, 'hex'),
      32,
      { N: 32768, r: 8, p: 1, maxmem: 48 * 1024 * 1024 },
      (err, result) => (err ? reject(err) : resolve(result))
    );
  });
  const valid = timingSafeEqual(derived, Buffer.from(hash, 'hex'));
  return valid && identity ? identity : null;
}
