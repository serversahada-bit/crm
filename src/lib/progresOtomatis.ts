// Progres CS harian otomatis: capaian per CS dari data order + leads CS akuisisi dari file Progres (data_crm_cs).
import { capaianPerCs, CsCapaian, emptyCapaian, Tim } from './capaian';
import type { Dataset } from './dataset';
import { monthDays } from './crmOrders';
import { monthParam, REPORT_PRODUCTS, todayWib } from './laporanOtomatis';
import { loadLeadsDaily } from './progresSheet';
import { monthRange } from './promoForm';
import type { XlsxSheet } from './xlsx';

export interface ProgresRow extends CsCapaian {
  leads: number; // dari file Progres (CS akuisisi); 0 bila tidak ada
}

export interface ProgresReport {
  month: string;
  tim: Tim | '';
  produk: string;
  days: string[]; // tanggal bulan ini s.d. hari ini, urut naik
  rows: ProgresRow[];
}

export async function progresReport(ds: Dataset, monthRaw: string, tim: string, produk: string): Promise<ProgresReport> {
  const month = monthParam(monthRaw);
  const [from, last] = monthRange(month);
  const today = todayWib();
  const to = last < today ? last : today;
  const codes = REPORT_PRODUCTS.find((p) => p.code === produk)?.codes ?? null;
  const timFilter = tim === 'CRM' || tim === 'CSO' ? tim : '';
  const [leads] = await Promise.all([loadLeadsDaily(from, to)]);
  const rows = capaianPerCs(ds, from, to, (o) => o.date, (o) => !codes || codes.includes(o.product))
    .filter((r) => !timFilter || r.tim === timFilter)
    .map((r) => {
      const name = r.cs.toUpperCase();
      let n = 0;
      for (const [key, v] of leads) if (key.endsWith(`|${name}`)) n += v;
      return { ...r, leads: r.tim === 'CSO' ? n : 0 };
    });
  return { month, tim: timFilter, produk: codes ? produk : '', days: monthDays(month, to).reverse(), rows };
}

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
