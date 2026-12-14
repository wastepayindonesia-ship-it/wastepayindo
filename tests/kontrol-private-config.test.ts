import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { getKontrolPrivateConfig } from '@/lib/server/kontrol-private-config';
const directories: string[]=[];
afterEach(()=>{vi.unstubAllEnvs();for(const p of directories.splice(0))rmSync(p,{recursive:true,force:true});});
const setup=(overrides:Record<string,unknown>={})=>{
  const dir=mkdtempSync(path.join(tmpdir(),'kontrol-config-synthetic-'));directories.push(dir);
  const file=path.join(dir,'config.json');writeFileSync(file,JSON.stringify({tenantId:'tenant-A',knownStaffRecord:{},devices:{admin:{phone:'620000000001',label:'Synthetic admin'},petugas:{phone:'620000000002',label:'Synthetic driver'}},sources:[],...overrides}),{mode:0o600});
  vi.stubEnv('WASTEPAY_KONTROL_CONFIG_FILE',file);
};
describe('private operational configuration boundary',()=>{
  it('has no implicit operational records when unconfigured',()=>{vi.stubEnv('WASTEPAY_KONTROL_CONFIG_FILE','');expect(getKontrolPrivateConfig('tenant-A').sources).toEqual([]);expect(getKontrolPrivateConfig('tenant-A').devices.admin.phone).toBe('');});
  it('preserves configured behavior only for the exact bound tenant',()=>{setup();expect(getKontrolPrivateConfig('tenant-A').devices.admin.label).toBe('Synthetic admin');expect(getKontrolPrivateConfig('tenant-B').devices.admin.phone).toBe('');});
  it('rejects unvalidated records and relative source paths without leaking values',()=>{setup({sources:['relative-private-file']});expect(()=>getKontrolPrivateConfig('tenant-A')).toThrow('Konfigurasi privat kontrol data tidak valid.');});
  it('rejects public-tree contact sources',()=>{setup({sources:[path.resolve('public/synthetic-contact.json')]});expect(()=>getKontrolPrivateConfig('tenant-A')).toThrow('Konfigurasi privat');});
  it('rejects unknown properties rather than accepting hidden credentials',()=>{setup({unexpected:'synthetic-value'});expect(()=>getKontrolPrivateConfig('tenant-A')).toThrow('Konfigurasi privat');});
});
