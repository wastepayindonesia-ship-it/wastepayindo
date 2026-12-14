import { beforeEach, describe, expect, it, vi } from 'vitest';
const fixture=vi.hoisted(()=>({
  staff:'620000000001',admin:'620000000002',driver:'620000000003',recipient:'620000000004',
  db:{pelanggan:{findMany:vi.fn()},petugas:{findMany:vi.fn()},user:{findMany:vi.fn()}},
}));
vi.mock('@/lib/prisma',()=>({prisma:fixture.db}));
vi.mock('fs',()=>({default:{existsSync:()=>false,readFileSync:()=>{throw Error('Tests never read operational files');}}}));
vi.mock('@/lib/server/kontrol-private-config',()=>({getKontrolPrivateConfig:(tenant:string)=>({tenantId:tenant,knownStaffRecord:{[fixture.staff]:{role:'petugas',nama:'Synthetic staff',jabatan:'Fixture',catatan:''}},devices:{admin:{phone:fixture.admin,label:'Synthetic admin'},petugas:{phone:fixture.driver,label:'Synthetic driver'}},sources:[]})}));
import { normalizePhone,formatPhoneIndo,detectLocation,getKontrolContacts,sendBlastWaWithRouting } from '@/lib/data-kontrol-service';
const scope={tenantId:'synthetic-tenant',isPilot:true};
beforeEach(()=>{vi.clearAllMocks();fixture.db.pelanggan.findMany.mockResolvedValue([]);fixture.db.petugas.findMany.mockResolvedValue([]);fixture.db.user.findMany.mockResolvedValue([]);});
describe('private configurable contact workflow (synthetic fixtures only)',()=>{
  it('normalizes numbers and handles empty input',()=>{expect(normalizePhone(null)).toBe('');expect(normalizePhone('+62 000 000 0004')).toBe(fixture.recipient);});
  it('formats numbers without depending on real operator identities',()=>{expect(formatPhoneIndo('')).toBe('-');expect(formatPhoneIndo(fixture.recipient)).toContain('-');});
  it('retains location classification',()=>{expect(detectLocation('Tabroni')).toBe('Blok Tabroni');});
  it('keeps internal staff excluded through the tenant-bound private configuration',async()=>{const r=await sendBlastWaWithRouting({scope,targets:[{phone:fixture.staff}],messageTemplate:'{nama}',dryRun:true});expect(r.totalSkipped).toBe(1);expect(r.totalSent).toBe(0);expect(r.details[0].reason).toContain('kru');});
  it('retains automatic sender selection without executing notifications',async()=>{const r=await sendBlastWaWithRouting({scope,targets:[{phone:fixture.recipient,source:'hp_admin'},{phone:'620000000005',source:'hp_petugas'}],messageTemplate:'{nama}',dryRun:true});expect(r.details.map(x=>x.senderUsed)).toEqual([fixture.admin,fixture.driver]);});
  it('retains explicitly authorized sender choice in dry-run',async()=>{const r=await sendBlastWaWithRouting({scope,targets:[{phone:fixture.recipient}],senderMode:'hp_admin',messageTemplate:'test',dryRun:true});expect(r.details[0].senderUsed).toBe(fixture.admin);});
  it('excludes already registered customer numbers',async()=>{fixture.db.pelanggan.findMany.mockResolvedValue([{noTelepon:fixture.recipient,kodePelanggan:'synthetic'}]);const r=await sendBlastWaWithRouting({scope,targets:[{phone:fixture.recipient}],messageTemplate:'test',dryRun:true});expect(r.totalSkipped).toBe(1);});
  it('returns public device metadata, never API tokens or real contact files',async()=>{vi.stubEnv('WA_API_KEY','synthetic-not-a-provider-key');try{const r=await getKontrolContacts(scope);expect(r.contacts).toEqual([]);expect(r.devices.admin.configured).toBe(true);expect(r.devices.admin).not.toHaveProperty('token');}finally{vi.unstubAllEnvs();}});
  it('denies live sends by default before any provider fetch',async()=>{vi.stubEnv('WASTEPAY_WA_EXECUTION_ENABLED','');const fetch=vi.spyOn(globalThis,'fetch');try{await expect(sendBlastWaWithRouting({scope,targets:[{phone:fixture.recipient}],messageTemplate:'test'})).rejects.toThrow('belum diotorisasi');expect(fetch).not.toHaveBeenCalled();}finally{fetch.mockRestore();vi.unstubAllEnvs();}});
});
