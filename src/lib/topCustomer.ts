// Top Customer per periode: peringkat customer menurut total pembayaran order di rentang tanggal tertentu
// (bukan total seumur hidup seperti Data Customer). Dipakai halaman /customers/top dan export-nya.
import type { SearchParams } from './params';
import { param } from './params';
import { CustomerView, memo } from './dataset';
import { CHANNEL_CRM, DEFAULT_PRODUCT_FILTER } from './normalize';
import { addDays, DateRange, monthStart, readRange } from './range';

export interface TopCustomer {
  rank: number;
  phone: string;
  name: string;
  provinsi: string;
  kota: string;
  lastCs: string; // CS order paling terakhir di periode
  trx: number; // jumlah baris order
  days: number; // hari beli (beberapa order di hari yang sama = 1)
  box: number;
  total: number;
  firstDate: string; // order pertama di periode
  lastDate: string; // order terakhir di periode
  customerSince: string; // order pertama seumur hidup ('' bila tidak diketahui)
}

export interface TopSummary {
  trx: number; // baris order di periode (sesuai channel)
  customers: number; // customer unik
  total: number; // total pembayaran semua customer
  box: number;
}

export const CHANNEL_OPTIONS = [
  { value: 'crm', label: 'CRM (Repeat Order)' },
  { value: 'cso', label: 'Iklan / WA (CSO)' },
  { value: 'semua', label: 'Semua channel' },
];

export const LIMIT_OPTIONS = [
  { value: '50', label: 'Top 50' },
  { value: '100', label: 'Top 100' },
  { value: '200', label: 'Top 200' },
  { value: '500', label: 'Top 500' },
  { value: 'semua', label: 'Semua customer' },
];

export interface TopFilters {
  range: DateRange;
  produk: string;
  channel: string; // 'crm' | 'cso' | 'semua'
  cs: string; // CS order terakhir di periode ('' = semua)
  limit: number; // Infinity = semua
  limitKey: string;
}

/** Bawaan: 3 bulan terakhir (awal bulan 2 bulan lalu s.d. hari ini). */
export function defaultTopRange(today: string): DateRange {
  const twoMonthsAgo = monthStart(addDays(monthStart(addDays(monthStart(today), -1)), -1));
  return { dari: twoMonthsAgo, sampai: today };
}

export function readTopFilters(sp: SearchParams, today: string): TopFilters {
  const channel = param(sp, 'channel', 'crm');
  const limitKey = LIMIT_OPTIONS.some((o) => o.value === param(sp, 'top')) ? param(sp, 'top') : '50';
  return {
    range: readRange(sp, defaultTopRange(today)),
    produk: param(sp, 'produk', 'all') || DEFAULT_PRODUCT_FILTER,
    channel: CHANNEL_OPTIONS.some((o) => o.value === channel) ? channel : 'crm',
    cs: param(sp, 'cs'),
    limit: limitKey === 'semua' ? Infinity : Number(limitKey),
    limitKey,
  };
}

const channelMatch = (channel: string, filter: string) => (filter === 'crm' ? channel === CHANNEL_CRM : filter === 'cso' ? channel !== CHANNEL_CRM : true);

/** Semua customer yang punya order di rentang & channel tsb, urut total pembayaran terbesar. Dihitung sekali per data. */
export function rankCustomers(view: CustomerView, range: DateRange, channel: string): { rows: TopCustomer[]; summary: TopSummary } {
  return memo(view, `top|${range.dari}|${range.sampai}|${channel}`, () => {
    const byPhone = new Map<string, TopCustomer & { daySet: Set<string> }>();
    const summary: TopSummary = { trx: 0, customers: 0, total: 0, box: 0 };
    // view.orders urut tanggal naik, jadi order terakhir yang ditemui = order terakhir di periode.
    for (const o of view.orders) {
      if (o.date < range.dari || o.date > range.sampai || !channelMatch(o.channel, channel)) continue;
      summary.trx++;
      summary.total += o.total;
      summary.box += o.qty;
      let c = byPhone.get(o.phone);
      if (!c) {
        const profile = view.byPhone.get(o.phone);
        c = {
          rank: 0,
          phone: o.phone,
          name: profile?.name || o.name,
          provinsi: o.provinsi || profile?.provinsi || '',
          kota: o.kota || profile?.kota || '',
          lastCs: o.cs,
          trx: 0,
          days: 0,
          box: 0,
          total: 0,
          firstDate: o.date,
          lastDate: o.date,
          customerSince: profile?.firstDate ?? '',
          daySet: new Set(),
        };
        byPhone.set(o.phone, c);
      }
      c.trx++;
      c.daySet.add(o.date);
      c.box += o.qty;
      c.total += o.total;
      c.lastDate = o.date;
      if (o.cs && o.cs !== '-') c.lastCs = o.cs;
      if (o.provinsi) c.provinsi = o.provinsi;
      if (o.kota) c.kota = o.kota;
    }
    const rows = [...byPhone.values()]
      .map(({ daySet, ...c }) => ({ ...c, days: daySet.size }))
      .sort((a, b) => b.total - a.total || b.box - a.box || (a.lastDate < b.lastDate ? 1 : -1));
    rows.forEach((r, i) => (r.rank = i + 1));
    summary.customers = rows.length;
    return { rows, summary };
  });
}

/** Peringkat setelah filter CS (peringkat tetap peringkat keseluruhan) dan batas Top N. */
export function topCustomers(view: CustomerView, f: TopFilters) {
  const { rows, summary } = rankCustomers(view, f.range, f.channel);
  const filtered = f.cs ? rows.filter((r) => r.lastCs.toLowerCase() === f.cs.toLowerCase()) : rows;
  const list = filtered.slice(0, f.limit);
  return { list, summary, filteredCount: filtered.length, listTotal: list.reduce((s, r) => s + r.total, 0) };
}

/** Pilihan CS: CS order terakhir customer di periode, urut terbanyak. */
export function topCsOptions(rows: TopCustomer[]): string[] {
  // "sherly" dan "SHERLY" satu orang: digabung tanpa membedakan huruf besar/kecil.
  const counts = new Map<string, { label: string; n: number }>();
  for (const r of rows) {
    if (!r.lastCs || r.lastCs === '-') continue;
    const key = r.lastCs.toLowerCase();
    const cur = counts.get(key) ?? { label: r.lastCs, n: 0 };
    cur.n++;
    counts.set(key, cur);
  }
  return [...counts.values()].sort((a, b) => b.n - a.n).map((c) => c.label);
}
