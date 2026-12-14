import type { DemoRole } from './config';
import { complaints, customers, estates, fleet, invoices, marketplace, officers, partners, payments, pickups, processing, routes } from './fixtures';

const TENANT = 'm-001', CASHIER_ESTATE = 'e-001', DRIVER = 'd-001', CUSTOMER = 'c-001';
export const EVENT_LIMIT = 32;
export const ACTIONS = ['pay', 'verify', 'reverse', 'complete', 'fail', 'photo', 'assign', 'vehicle', 'complain', 'resolve', 'onboard', 'role-review', 'review', 'process'] as const;
export type Action = typeof ACTIONS[number];
export type DemoEvent = { a: Action; id: string };
export type Row = { id: string; cells: string[]; actions?: { a: Action; label: string }[] };
export type Section = { key: string; title: string; columns: string[]; rows: Row[] };
const byCustomer = new Map(customers.map(c => [c.id, c]));
const paid = new Set(payments.map(p => p.invoice));
const fmt = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
export const currency = (n: number) => fmt.format(n);
export function settlement(cents: number, source: 'MITRA' | 'WASTEPAY') {
  if (!Number.isSafeInteger(cents) || cents < 0 || cents > 10 ** 12) throw new RangeError('Nominal simulasi tidak sah');
  const fee = Math.floor((cents * (source === 'MITRA' ? 5 : 10) + 50) / 100);
  return { paid: cents, fee, net: cents - fee };
}
export function customerAllowed(role: DemoRole, id: string, capability: 'finance' | 'complaints' | 'roster'): boolean {
  const c = byCustomer.get(id);
  if (!c) return false;
  if (role === 'pelanggan') return c.id === CUSTOMER && capability !== 'roster';
  if (role === 'superadmin') return capability !== 'roster';
  if (c.tenant !== TENANT) return false;
  if (role === 'admin') return true;
  if (role === 'kasir') return capability === 'finance' && c.estate === CASHIER_ESTATE;
  if (role === 'operasional') return capability === 'complaints';
  return false;
}
export function pickupAllowed(role: DemoRole, job: typeof pickups[number], officer = job.officer): boolean {
  const c = byCustomer.get(job.customer)!;
  if (role === 'petugas') return c.tenant === TENANT && officer === DRIVER;
  if (role === 'pelanggan') return job.customer === CUSTOMER;
  return role === 'superadmin' || ((role === 'admin' || role === 'operasional') && c.tenant === TENANT);
}
function last(events: DemoEvent[], id: string, actions: Action[]) {
  return events.findLast(e => e.id === id && actions.includes(e.a))?.a;
}
function paymentState(events: DemoEvent[], id: string) {
  const act = last(events, id, ['pay', 'verify', 'reverse']);
  return act === 'pay' ? 'Dibayar (simulasi)' : act === 'verify' ? 'Terverifikasi' : act === 'reverse' ? 'Dibalik (simulasi)' : paid.has(id) ? 'Terverifikasi' : 'Belum dibayar';
}
function pickupState(events: DemoEvent[], j: typeof pickups[number]) {
  switch (last(events, j.id, ['complete', 'fail'])) {
    case 'complete': return 'Selesai';
    case 'fail': return 'Gagal — titik tidak dapat diakses';
    default: return j.status;
  }
}
function assigned(events: DemoEvent[], j: typeof pickups[number]) {
  if (!last(events, j.id, ['assign'])) return j.officer;
  const c = byCustomer.get(j.customer)!;
  return officers.find(o => o.tenant === c.tenant && o.id !== j.officer)?.id ?? j.officer;
}
function spareVehicle(j: typeof pickups[number]) {
  return fleet.find(v => v.tenant === byCustomer.get(j.customer)!.tenant && v.id !== j.vehicle);
}
function vehicle(events: DemoEvent[], j: typeof pickups[number]) {
  return (last(events, j.id, ['vehicle']) ? spareVehicle(j)?.id : null) ?? j.vehicle;
}
export function acceptEvent(role: DemoRole, events: DemoEvent[], raw: unknown): DemoEvent | null {
  if (events.length >= EVENT_LIMIT || !raw || typeof raw !== 'object') return null;
  const { a, id } = raw as Partial<DemoEvent>;
  if (!ACTIONS.includes(a as Action) || typeof id !== 'string' || !/^[a-z]-\d{3}$/.test(id)) return null;
  const event = { a: a as Action, id };
  if (a === 'pay' || a === 'verify' || a === 'reverse') {
    const invoice = invoices.find(i => i.id === id);
    if (!invoice || !['kasir', 'pelanggan'].includes(role) || !customerAllowed(role, invoice.customer, 'finance')) return null;
    const status = paymentState(events, id);
    const ok = a === 'pay' ? status === 'Belum dibayar' || status.startsWith('Dibalik')
      : role === 'kasir' && (a === 'verify' ? status.startsWith('Dibayar') : status === 'Terverifikasi');
    return ok ? event : null;
  }
  if (a === 'complete' || a === 'fail' || a === 'assign' || a === 'vehicle' || a === 'photo') {
    const item = pickups.find(j => j.id === id);
    if (!item || !pickupAllowed(role, item, assigned(events, item))) return null;
    const status = pickupState(events, item);
    if (a === 'assign' || a === 'vehicle') return role === 'operasional' && status === 'Ditugaskan' && !last(events, id, [a]) && (a !== 'vehicle' || spareVehicle(item)) ? event : null;
    if (a === 'photo') return role === 'petugas' && status === 'Selesai' && !last(events, id, ['photo']) ? event : null;
    return role === 'petugas' && status === 'Ditugaskan' ? event : null;
  }
  if (last(events, id, [event.a])) return null;
  if (a === 'complain') return role === 'pelanggan' && id === CUSTOMER ? event : null;
  if (a === 'resolve') {
    const q = complaints.find(c => c.id === id);
    const linkedJob = q && pickups.some(j => j.customer === q.customer && pickupAllowed('petugas', j, assigned(events, j)));
    return q && q.status === 'Dibuka' && (role === 'petugas' ? linkedJob : ['admin', 'operasional'].includes(role) && customerAllowed(role, q.customer, 'complaints')) ? event : null;
  }
  if (a === 'onboard') return role === 'superadmin' && partners.some(p => p.id === id && !p.active) ? event : null;
  if (a === 'role-review') return role === 'superadmin' && officers.some(o => o.id === id) ? event : null;
  if (a === 'review') return role === 'admin' && customers.some(c => c.id === id && customerAllowed(role, id, 'roster')) ? event : null;
  if (a === 'process') return role === 'operasional' && processing.some(t => t.id === id && t.tenant === TENANT) ? event : null;
  return null;
}
export function replay(role: DemoRole, raw: unknown): DemoEvent[] | null {
  if (!Array.isArray(raw) || raw.length > EVENT_LIMIT) return null;
  const events: DemoEvent[] = [];
  for (const item of raw) {
    const e = acceptEvent(role, events, item);
    if (!e) return null;
    events.push(e);
  }
  return events;
}
const actionLabels: Record<Action, string> = {
  pay: 'Simulasikan bayar', verify: 'Verifikasi', reverse: 'Balik pembayaran', complete: 'Selesaikan', fail: 'Laporkan gagal',
  photo: 'Tandai bukti simulasi', assign: 'Alihkan ke petugas cadangan', vehicle: 'Gunakan armada cadangan', complain: 'Ajukan aduan simulasi', resolve: 'Tindak lanjuti',
  onboard: 'Simulasikan onboarding', 'role-review': 'Simulasikan tinjau peran', review: 'Tandai ditinjau', process: 'Simulasikan pengolahan',
};
export function workspaceData(role: DemoRole, events: DemoEvent[]): Section[] {
  const sections: Section[] = [];
  const row = (id: string, cells: string[], offered: Action[] = []): Row => ({ id, cells,
    actions: offered.filter(a => acceptEvent(role, events, { a, id })).map(a => ({ a, label: actionLabels[a] })) });
  const section = (key: string, title: string, columns: string[], rows: Row[]) => sections.push({ key, title, columns, rows });
  if (role === 'superadmin') {
    section('mitra', 'Mitra dan cakupan layanan', ['Mitra', 'Layanan', 'Pelanggan', 'Zona'], partners.map(p => row(p.id, [p.name,
      p.active || last(events, p.id, ['onboard']) ? 'Aktif (simulasi)' : 'Calon mitra', String(customers.filter(c => c.tenant === p.id).length),
      String(routes.filter(r => r.tenant === p.id).length)], ['onboard'])));
    section('pasar', 'Pasar daur ulang', ['Produk', 'Stok simulasi'], marketplace.map(s => row(s.id, [s.name, String(s.stock)])));
  }
  if (role === 'admin') section('pelanggan', 'Pelanggan dan unit', ['Pelanggan', 'Unit', 'Hunian', 'Peninjauan'],
    customers.filter(c => customerAllowed(role, c.id, 'roster')).map(c => row(c.id, [c.name, c.unit, c.estate, last(events, c.id, ['review']) ? 'Ditinjau' : 'Belum ditinjau'], ['review'])));
  if (role === 'superadmin' || role === 'admin') {
    section('hunian', 'Hunian', ['Hunian', 'Mitra', 'Unit simulasi'], estates.filter(e => role === 'superadmin' || e.tenant === TENANT)
      .map(e => row(e.id, [e.name, e.tenant, String(customers.filter(c => c.estate === e.id).length)])));
    section('staf', 'Staf dan peran', ['Staf', 'Mitra', 'Peninjauan'], officers.filter(o => role === 'superadmin' || o.tenant === TENANT)
      .map(o => row(o.id, [o.name, o.tenant, last(events, o.id, ['role-review']) ? 'Ditinjau (simulasi)' : 'Petugas'], ['role-review'])));
  }
  const jobs = pickups.filter(j => pickupAllowed(role, j, assigned(events, j)));
  if (['admin', 'operasional', 'petugas'].includes(role)) section('armada', 'Armada dan rute', ['Armada', 'Mitra'],
    fleet.filter(v => v.tenant === TENANT && (role !== 'petugas' || jobs.some(j => vehicle(events, j) === v.id))).map(v => row(v.id, [v.name, v.tenant])));
  if (role === 'operasional') section('zona', 'Zona layanan', ['Zona', 'Hunian'], routes.filter(r => r.tenant === TENANT).map(r => row(r.id, [r.name, r.estate])));
  if (role !== 'kasir') section('angkut', 'Kartu angkut dan progres', ['Titik fiksi', 'Zona', 'Armada', 'Petugas', 'Progres', 'Bukti simulasi'],
    jobs.map(j => row(j.id, [byCustomer.get(j.customer)!.unit, j.route,
      vehicle(events, j), assigned(events, j), pickupState(events, j), last(events, j.id, ['photo']) ? 'Ditandai; tanpa unggah' : '—'], ['assign', 'vehicle', 'complete', 'fail', 'photo'])));
  if (['petugas', 'operasional', 'admin'].includes(role)) {
    section('progres', 'Laporan pengumpulan dan insiden simulasi', ['Ditugaskan', 'Selesai', 'Gagal'], [row('progres',
      ['Ditugaskan', 'Selesai', 'Gagal'].map(s => String(jobs.filter(j => pickupState(events, j).startsWith(s)).length)))]);
  }
  const finance = invoices.filter(i => customerAllowed(role, i.customer, 'finance'));
  if (finance.length) {
    const rows = finance.map(i => {
      const c = byCustomer.get(i.customer)!; const status = paymentState(events, i.id);
      const s = settlement(status.startsWith('Dibayar') || status === 'Terverifikasi' ? i.amount : 0, c.source);
      return { i, c, s, status };
    });
    section('tagihan', 'Tagihan, riwayat dan kuitansi SIMULASI / DEMO', ['Pelanggan', 'Periode', 'Tagihan', 'Status', 'Dibayar', 'Platform', 'Setoran simulasi'],
      rows.map(({ i, c, s, status }) => row(i.id, [c.name, i.month, currency(i.amount), status, currency(s.paid), `${currency(s.fee)} (${c.source === 'MITRA' ? '5%' : '10%'})`, currency(s.net)], ['pay', 'verify', 'reverse'])));
    if (role !== 'pelanggan') section('rekap', 'Rekonsiliasi dan komisi simulasi', ['Dibayar', 'Komisi', 'Setoran simulasi', 'Belum lunas'],
      [row('rekap', [currency(rows.reduce((n, r) => n + r.s.paid, 0)), currency(rows.reduce((n, r) => n + r.s.fee, 0)), currency(rows.reduce((n, r) => n + r.s.net, 0)), String(rows.filter(r => r.s.paid === 0).length)])]);
  }
  if (role !== 'kasir') section('aduan', 'Aduan layanan', ['Titik fiksi', 'Kategori', 'Status'], [
    ...complaints.filter(q => role === 'petugas' ? pickups.some(j => j.customer === q.customer && pickupAllowed(role, j, assigned(events, j))) : customerAllowed(role, q.customer, 'complaints'))
      .map(q => row(q.id, [byCustomer.get(q.customer)!.unit, q.topic, last(events, q.id, ['resolve']) ? 'Ditindaklanjuti' : q.status], ['resolve'])),
    ...(role === 'pelanggan' ? [row(CUSTOMER, ['Unit sendiri', 'Angkut terlewat (contoh)', last(events, CUSTOMER, ['complain']) ? 'Aduan tercatat' : 'Belum diajukan'], ['complain'])] : []),
  ]);
  if (role === 'operasional' || role === 'superadmin') section('olah', 'Pengolahan sampah dan TPA', ['Batch', 'Berat', 'Status'],
    processing.filter(t => role === 'superadmin' || t.tenant === TENANT).map(t => row(t.id, [t.name, `${t.kg} kg`, last(events, t.id, ['process']) ? 'Diolah (simulasi)' : 'Menunggu'], ['process'])));
  if (role === 'pelanggan') {
    const c = byCustomer.get(CUSTOMER)!;
    section('profil', 'Profil dan notifikasi simulasi', ['Nama', 'Unit', 'Notifikasi'], [row(c.id, [c.name, c.unit, 'Portal fiksi — tidak ada pesan sungguhan'])]);
  }
  section('aktivitas', 'Aktivitas sesi', ['Aksi', 'Referensi'], events.slice().reverse().map((e, n) => row(`aktivitas-${n}`, [actionLabels[e.a], e.id])));
  return sections;
}
