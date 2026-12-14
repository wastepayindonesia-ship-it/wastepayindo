const id = (prefix: string, n: number) => `${prefix}-${String(n + 1).padStart(3, '0')}`;
const range = <T>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));
export const partners = range(3, i => ({ id: id('m', i), name: `Mitra Fiksi ${i + 1}`, active: i !== 2 }));
export const estates = range(5, i => ({ id: id('e', i), tenant: partners[i % 3].id, name: `Hunian Fiksi ${i + 1}` }));
export const routes = range(20, i => ({ id: id('r', i), estate: estates[i % 5].id, tenant: estates[i % 5].tenant, name: `Zona Simulasi ${i + 1}` }));
export const fleet = range(5, i => ({ id: id('v', i), tenant: estates[i].tenant, name: `Armada Fiksi ${i + 1}` }));
export const officers = range(8, i => ({ id: id('d', i), tenant: partners[i % 3].id, name: `Petugas Fiksi ${i + 1}` }));
export const customers = range(150, i => ({
  id: id('c', i), name: `Pelanggan Fiksi ${i + 1}`, email: `fiksi-${i + 1}@${['example', 'com'].join('.')}`,
  estate: estates[i % 5].id, tenant: estates[i % 5].tenant, unit: `Unit Simulasi ${i + 1}`,
  source: i % 2 === 0 ? 'MITRA' as const : 'WASTEPAY' as const,
}));
export const invoices = range(300, i => ({
  id: id('i', i), customer: customers[i % 150].id, amount: 25000 + (i % 7) * 2500,
  month: i < 150 ? '2026-10' : '2026-11',
}));
export const payments = invoices.slice(0, 100).map((invoice, i) => ({ id: id('p', i), invoice: invoice.id, amount: invoice.amount }));
export const pickups = range(200, i => {
  const c = customers[i % 150], team = officers.filter(d => d.tenant === c.tenant), vehicles = fleet.filter(v => v.tenant === c.tenant);
  const zones = routes.filter(r => r.estate === c.estate);
  return { id: id('j', i), customer: c.id, route: zones[i % zones.length].id, officer: team[i % team.length].id,
    vehicle: vehicles[i % vehicles.length].id, status: i % 7 === 0 ? 'Selesai' : 'Ditugaskan' };
});
export const complaints = range(30, i => ({ id: id('q', i), customer: customers[i].id, topic: i % 2 ? 'Akses titik' : 'Angkut terlewat', status: i % 4 === 0 ? 'Ditutup' : 'Dibuka' }));
export const processing = range(12, i => ({ id: id('t', i), tenant: partners[i % 3].id, name: `Batch Olah Fiksi ${i + 1}`, kg: 30 + i * 5 }));
export const marketplace = range(6, i => ({ id: id('s', i), name: `Produk Daur Ulang Fiksi ${i + 1}`, stock: i + 4 }));
