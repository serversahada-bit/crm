import { Customer, CustomerView, memo } from './dataset';
import { normalizePhone } from './normalize';
import { param, SearchParams } from './params';
import { readRange } from './range';

export const SORTS: { value: string; label: string; fn: (a: Customer, b: Customer) => number }[] = [
  { value: 'terbaru', label: 'Order terakhir (terbaru)', fn: (a, b) => (a.lastDate < b.lastDate ? 1 : a.lastDate > b.lastDate ? -1 : 0) },
  { value: 'ro', label: 'Jumlah RO terbanyak', fn: (a, b) => b.orders - a.orders || b.spend - a.spend },
  { value: 'belanja', label: 'Total belanja terbesar', fn: (a, b) => b.spend - a.spend },
  { value: 'lama', label: 'Customer terlama', fn: (a, b) => (a.firstDate < b.firstDate ? -1 : a.firstDate > b.firstDate ? 1 : 0) },
  { value: 'recency', label: 'Paling lama tidak beli', fn: (a, b) => b.recency - a.recency },
];

export interface CustomerFilters {
  q: string;
  segmen: string;
  status: string;
  tahun: string;
  /** Rentang tanggal "YYYY-MM-DD" ('' = tanpa filter); dicocokkan dengan order pertama, ada order di rentang itu, atau order terakhir (lihat `dasar`). */
  dari: string;
  sampai: string;
  dasar: string; // '' (= order pertama) | 'beli' | 'terakhir'
  tipe: string; // '' | 'ro' | 'sekali' | 'retur'
  sumber: string; // '' | CustomerSource
  cs: string;
  crm: string;
  kota: string;
  sort: string;
  catatan: string; // '' | 'ada' (hanya customer yang punya catatan) | 'tanpa'
  /** 'ikut' = customer yang baru beli (lihat Customer.boughtRecently) tetap ditampilkan di daftar segmen. */
  baru: string;
}

/** Rentang tanggal dari ?dari&sampai (atau ?bulan= lama); kosong bila tidak diisi = semua customer. */
function customerRange(sp: SearchParams): { dari: string; sampai: string } {
  const has = ['dari', 'sampai', 'bulan'].some((k) => param(sp, k));
  return has ? readRange(sp, { dari: '', sampai: '' }) : { dari: '', sampai: '' };
}

export function readCustomerFilters(sp: SearchParams): CustomerFilters {
  return {
    q: param(sp, 'q'),
    segmen: param(sp, 'segmen'),
    status: param(sp, 'status'),
    tahun: param(sp, 'tahun'),
    ...customerRange(sp),
    dasar: ['beli', 'terakhir'].includes(param(sp, 'dasar')) ? param(sp, 'dasar') : '',
    tipe: param(sp, 'tipe'),
    sumber: param(sp, 'sumber'),
    cs: param(sp, 'cs'),
    crm: param(sp, 'crm'),
    kota: param(sp, 'kota'),
    sort: param(sp, 'sort', 'terbaru'),
    catatan: ['ada', 'tanpa'].includes(param(sp, 'catatan')) ? param(sp, 'catatan') : '',
    baru: param(sp, 'baru'),
  };
}

/** `notePhones` = no. HP yang punya catatan (lihat customerNotes.ts), dipakai filter `catatan`. */
export function filterCustomers(view: CustomerView, f: CustomerFilters, notePhones?: ReadonlySet<string> | ReadonlyMap<string, unknown>): Customer[] {
  const q = f.q.toLowerCase();
  const qPhone = q.replace(/\D/g, '').length >= 4 ? (normalizePhone(q) ?? q.replace(/\D/g, '').replace(/^0/, '')) : '';
  const kota = f.kota.toLowerCase();

  const sort = SORTS.find((s) => s.value === f.sort) ?? SORTS[0];
  // Mengurutkan ±120 ribu customer cukup sekali per urutan; filter menjaga urutan tsb.
  const sorted = memo(view, `sort|${sort.value}`, () => [...view.customers].sort(sort.fn));
  // Customer yang punya order (produk & periode view ini) di rentang f.dari - f.sampai.
  const hasRange = !!(f.dari && f.sampai);
  const within = (d: string) => d >= f.dari && d <= f.sampai;
  const buyers =
    hasRange && f.dasar === 'beli'
      ? memo(view, `beli|${f.dari}|${f.sampai}`, () => new Set(view.orders.filter((o) => within(o.date)).map((o) => o.phone)))
      : null;
  return sorted.filter((c) => {
    if (q && !(c.name.toLowerCase().includes(q) || (qPhone && c.phone.includes(qPhone)))) return false;
    if (f.segmen && c.segment !== f.segmen) return false;
    // Daftar segmen dipakai untuk blast: customer yang baru beli produk lain / di tahun berikutnya tidak ikut.
    if (f.segmen && c.boughtRecently && f.baru !== 'ikut') return false;
    if (f.status && c.status !== f.status) return false;
    if (f.tahun && !c.firstDate.startsWith(f.tahun)) return false;
    if (hasRange) {
      if (buyers ? !buyers.has(c.phone) : !within(f.dasar === 'terakhir' ? c.lastDate : c.firstDate)) return false;
    }
    if (f.tipe === 'ro' && c.orders < 2) return false;
    if (f.tipe === 'sekali' && c.orders !== 1) return false;
    if (f.tipe === 'retur' && c.returs === 0) return false;
    if (f.sumber && c.source !== f.sumber) return false;
    if (f.cs && c.lastCs !== f.cs) return false;
    if (f.crm && c.crm !== f.crm) return false;
    if (kota && !c.kota.toLowerCase().includes(kota)) return false;
    if (f.catatan && notePhones && notePhones.has(c.phone) !== (f.catatan === 'ada')) return false;
    return true;
  });
}

/** Daftar CS yang muncul sebagai CS order terakhir, urut terbanyak. */
export function csOptions(view: CustomerView): string[] {
  const counts = new Map<string, number>();
  for (const c of view.customers) if (c.lastCs !== '-') counts.set(c.lastCs, (counts.get(c.lastCs) ?? 0) + 1);
  return [...counts.entries()].filter(([, n]) => n >= 20).sort((a, b) => b[1] - a[1]).map(([k]) => k);
}

/** Nama CRM pemegang customer: tim pembagian dulu, lalu nama lain dari data_customer yang cukup sering muncul. */
export function crmOptions(view: CustomerView, team: string[]): string[] {
  const counts = new Map<string, number>();
  for (const c of view.customers) if (c.crm) counts.set(c.crm, (counts.get(c.crm) ?? 0) + 1);
  const others = [...counts.entries()].filter(([k, n]) => n >= 20 && !team.includes(k)).sort((a, b) => b[1] - a[1]);
  return [...team, ...others.map(([k]) => k)];
}
