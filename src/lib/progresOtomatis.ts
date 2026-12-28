// Progres CS harian otomatis: capaian per CS dari data order + leads CS akuisisi dari file Progres (data_crm_cs),
// dan CR data baru / CR customer RO 1 up (data 2 bulan terakhir) per CRM pemegang customer.
import { Capaian, capaianPerCs, CsCapaian, csKey as holderKey, emptyCapaian, Tim } from './capaian';
import type { Order } from './dataset';
import { PROGRES_HIDDEN_CS } from './config';
import type { Dataset } from './dataset';
import { datesDesc, rangeLabel, REPORT_PRODUCTS, todayWib } from './laporanOtomatis';
import type { DateRange } from './range';
import type { OwnFilter } from './scope';
import { CHANNEL_CRM } from './normalize';
import { loadLeadsDaily } from './progresSheet';
import type { XlsxSheet } from './xlsx';

/** Data customer pegangan satu CRM dan berapa yang closing (beli lagi) di bulan laporan. */
export interface CrPool {
  data: number;
  closing: number;
}

export interface CrmCr {
  baru: CrPool; // customer baru 1x beli
  ro: CrPool; // customer RO 1 up (sudah >= 2x beli)
}

/** Panjang "data 2 bulan terakhir": order terakhir customer jatuh di N bulan sebelum bulan laporan. */
export const CR_DATA_MONTHS = 2;

export interface ProgresRow extends CsCapaian {
  leads: number; // dari file Progres (CS akuisisi); 0 bila tidak ada
  cr: CrmCr | null; // hanya CS tim CRM yang memegang customer
}

const crCache = new WeakMap<Dataset, Map<string, Map<string, CrmCr>>>();

/**
 * CR per CRM untuk bulan laporan (from..to). Data = customer yang order terakhirnya (sebelum bulan laporan) jatuh di
 * CR_DATA_MONTHS bulan sebelumnya, dipisah baru (1x beli) dan RO 1 up (>= 2x beli; beberapa order di hari yang sama =
 * 1 kali beli). Closing = customer data itu yang order lagi (produk & channel apa pun) di bulan laporan.
 * Data baru milik CRM pemegang (menu Pembagian CRM / kolom crm data_customer); RO 1 up milik CS CRM yang melayani order
 * terakhirnya (kolom crm data_customer masih berisi CRM lama), atau pemegang bila order terakhirnya bukan lewat CRM.
 */
export function crmCr(ds: Dataset, from: string, to: string): Map<string, CrmCr> {
  let byRange = crCache.get(ds);
  if (!byRange) crCache.set(ds, (byRange = new Map()));
  const hit = byRange.get(`${from}|${to}`);
  if (hit) return hit;

  const start = new Date(`${from}T00:00:00Z`);
  start.setUTCMonth(start.getUTCMonth() - CR_DATA_MONTHS);
  const windowStart = start.toISOString().slice(0, 10);
  const result = new Map<string, CrmCr>();
  for (const [phone, list] of ds.ordersByPhone) {
    let days = 0;
    let lastDay = -1;
    let last: Order | null = null;
    let closing = false;
    for (const o of list) {
      if (o.date >= from) {
        closing = o.date <= to;
        break;
      }
      if (o.day !== lastDay) {
        days++;
        lastDay = o.day;
      }
      last = o;
    }
    if (!last || last.date < windowStart) continue;
    const holder = holderKey(ds.assignments.get(phone)?.crm ?? ds.profiles.get(phone)?.crm ?? '');
    const key = days > 1 && last.channel === CHANNEL_CRM && last.cs !== '-' ? holderKey(last.cs) : holder;
    if (!key) continue;
    let cr = result.get(key);
    if (!cr) result.set(key, (cr = { baru: { data: 0, closing: 0 }, ro: { data: 0, closing: 0 } }));
    const pool = days === 1 ? cr.baru : cr.ro;
    pool.data++;
    if (closing) pool.closing++;
  }
  byRange.set(`${from}|${to}`, result);
  return result;
}

export interface ProgresReport {
  month: string;
  tim: Tim | '';
  produk: string;
  days: string[]; // tanggal bulan ini s.d. hari ini, urut naik
  rows: ProgresRow[];
}

/** Gabungkan variasi nama satu CS di tim yang sama (mis. Sherly + Sherly_fr, "sherly:-") jadi satu baris. */
function mergeSameCs(rows: CsCapaian[]): CsCapaian[] {
  const byKey = new Map<string, CsCapaian>();
  const add = (into: Capaian, c: Capaian) => {
    for (const k of Object.keys(into) as (keyof Capaian)[]) into[k] += c[k];
  };
  for (const r of rows) {
    const key = `${r.tim}|${holderKey(r.cs) || r.cs}`;
    const hit = byKey.get(key);
    if (!hit) {
      byKey.set(key, { ...r, total: { ...r.total }, byKey: new Map([...r.byKey].map(([k, v]) => [k, { ...v }])) });
      continue;
    }
    // Nama tampilan: variasi dengan box terbanyak (biasanya nama utama).
    if (r.total.qty > hit.total.qty) hit.cs = r.cs;
    add(hit.total, r.total);
    for (const [k, v] of r.byKey) {
      const c = hit.byKey.get(k);
      if (c) add(c, v);
      else hit.byKey.set(k, { ...v });
    }
  }
  return [...byKey.values()].sort((a, b) => a.tim.localeCompare(b.tim) || b.total.qty - a.total.qty);
}

export async function progresReport(ds: Dataset, range: DateRange, tim: string, produk: string, own: OwnFilter | null = null): Promise<ProgresReport> {
  const month = rangeLabel(range);
  const from = range.dari;
  const today = todayWib();
  const to = range.sampai < today ? range.sampai : today;
  const codes = REPORT_PRODUCTS.find((p) => p.code === produk)?.codes ?? null;
  const timFilter = tim === 'CRM' || tim === 'CSO' ? tim : '';
  const [leads] = await Promise.all([loadLeadsDaily(from, to)]);
  const cr = crmCr(ds, from, to);
  const rows = mergeSameCs(capaianPerCs(ds, from, to, (o) => o.date, (o) => !codes || codes.includes(o.product)))
    .filter((r) => (!timFilter || r.tim === timFilter) && !PROGRES_HIDDEN_CS.includes(r.cs.toLowerCase()) && (!own || own.cs(r.cs)))
    .map((r) => {
      const name = r.cs.toUpperCase();
      let n = 0;
      for (const [key, v] of leads) if (key.endsWith(`|${name}`)) n += v;
      return { ...r, leads: r.tim === 'CSO' ? n : 0, cr: r.tim === 'CRM' ? (cr.get(holderKey(r.cs)) ?? null) : null };
    });
  return { month, tim: timFilter, produk: codes ? produk : '', days: datesDesc(from, to).reverse(), rows };
}

const crPct = (p: CrPool | undefined) => (p?.data ? Math.round((p.closing / p.data) * 10000) / 100 : null);

export function progresSheets(r: ProgresReport): XlsxSheet[] {
  return [
    {
      name: `Rekap CS ${r.month}`,
      columns: [
        { header: 'Tim', width: 6 },
        { header: 'CS', width: 16 },
        { header: 'Leads (Progres)', width: 10, money: true },
        { header: 'Closing / Alamat', width: 10, money: true },
        { header: 'CR (%)', width: 8 },
        { header: 'Data Baru (2 bln)', width: 10, money: true },
        { header: 'Closing Data Baru', width: 10, money: true },
        { header: 'CR Data Baru (%)', width: 9 },
        { header: 'Data RO 1 Up (2 bln)', width: 10, money: true },
        { header: 'Closing RO 1 Up', width: 10, money: true },
        { header: 'CR RO 1 Up (%)', width: 9 },
        { header: 'Customer Baru', width: 9, money: true },
        { header: 'RO 1', width: 8, money: true },
        { header: 'RO 2+', width: 8, money: true },
        { header: 'Box', width: 9, money: true },
        { header: 'Up Sell', width: 8 },
        { header: 'Omset', width: 14, money: true },
      ],
      rows: r.rows.map((x) => [
        x.tim,
        x.cs,
        x.leads || null,
        x.total.closing,
        x.leads ? Math.round((x.total.closing / x.leads) * 10000) / 100 : null,
        x.cr?.baru.data ?? null,
        x.cr?.baru.closing ?? null,
        crPct(x.cr?.baru),
        x.cr?.ro.data ?? null,
        x.cr?.ro.closing ?? null,
        crPct(x.cr?.ro),
        x.total.baru,
        x.total.ro1,
        x.total.ro2,
        x.total.qty,
        x.total.closing ? Math.round((x.total.qty / x.total.closing) * 100) / 100 : null,
        x.total.omset,
      ]),
    },
    {
      name: 'Closing per Hari',
      columns: [{ header: 'Tim', width: 6 }, { header: 'CS', width: 16 }, ...r.days.map((d) => ({ header: d.slice(8), width: 5 })), { header: 'Total', width: 8 }],
      rows: r.rows.map((x) => [x.tim, x.cs, ...r.days.map((d) => (x.byKey.get(d) ?? emptyCapaian()).closing || null), x.total.closing]),
    },
  ];
}
