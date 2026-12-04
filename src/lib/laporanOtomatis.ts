// Laporan harian otomatis dari data (tanpa input manual): Omset & Promo, Biaya CRM, Performa Blast.
// Halaman dan export Excel memakai fungsi yang sama agar angkanya selalu sama.
import { listCosts, CostRecord, COST_CATEGORIES } from './biayaLain';
import { listRange as listBlasts } from './blasting';
import { CrmOrder, DayTotals, emptyTotals, loadCrmOrders, monthDays, sumTotals, totalsBy } from './crmOrders';
import type { Dataset } from './dataset';
import type { ProductCode } from './normalize';
import { loadCosDaily } from './progresSheet';
import { monthRange } from './promoForm';
import type { XlsxSheet } from './xlsx';

/** Produk yang dipisah di laporan harian (sama dengan sheet Progres); produk lain digabung "Produk lain". */
export const REPORT_PRODUCTS: { code: string; label: string; codes: ProductCode[] }[] = [
  { code: 'GM', label: 'Gamamilk', codes: ['GM'] },
  { code: 'GMP', label: 'Gamamilk Premium', codes: ['GMP'] },
  { code: 'GMPLUS', label: 'Gamamilk Plus', codes: ['GMPLUS'] },
  { code: 'SEREAL', label: 'Gamamilk Sereal', codes: ['SEREAL'] },
  { code: 'LAIN', label: 'Produk lain', codes: ['ETF', 'PB', 'GNAIT', 'LAIN'] },
];

export const reportProductOf = (p: ProductCode) => REPORT_PRODUCTS.find((r) => r.codes.includes(p))?.code ?? 'LAIN';
export const reportProductLabel = (code: string) => REPORT_PRODUCTS.find((r) => r.code === code)?.label ?? code;

/** Tanggal hari ini di WIB, "YYYY-MM-DD". */
export function todayWib(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
}

/** Bulan "YYYY-MM" dari parameter, atau bulan berjalan. */
export function monthParam(raw: string): string {
  return /^\d{4}-\d{2}$/.test(raw) ? raw : todayWib().slice(0, 7);
}

/** Batas akhir laporan: akhir bulan, atau hari ini untuk bulan berjalan. */
function untilOf(month: string): string {
  const [, last] = monthRange(month);
  const today = todayWib();
  return last < today ? last : today;
}

// ---------- Omset & Promo Harian ----------

export interface PromoDayRow {
  date: string;
  t: DayTotals;
  salesPromotion: number; // dari file Progres (pembanding)
}

export interface PromoReport {
  month: string;
  produk: string; // '' = semua produk
  days: PromoDayRow[];
  total: DayTotals;
  totalSalesPromotion: number;
  perProduct: { code: string; t: DayTotals; salesPromotion: number }[];
}

export async function promoReport(ds: Dataset, month: string, produk: string): Promise<PromoReport> {
  const [from] = monthRange(month);
  const until = untilOf(month);
  const [orders, cos] = await Promise.all([loadCrmOrders(ds, from, until), loadCosDaily(month)]);
  const inScope = (o: CrmOrder) => !produk || reportProductOf(o.product) === produk;
  const byDay = totalsBy(orders.filter(inScope), (o) => o.date);
  const spOf = (date: string, code: string) =>
    REPORT_PRODUCTS.filter((r) => !code || r.code === code).reduce((s, r) => s + (cos.get(`${date}|${r.codes[0]}`)?.salesPromotion ?? 0), 0);
  const days = monthDays(month, until).map((date) => ({ date, t: byDay.get(date) ?? emptyTotals(), salesPromotion: spOf(date, produk) }));
  const byProduct = totalsBy(orders, (o) => reportProductOf(o.product));
  const dates = monthDays(month, until);
  return {
    month,
    produk,
    days,
    total: sumTotals(days.map((d) => d.t)),
    totalSalesPromotion: days.reduce((s, d) => s + d.salesPromotion, 0),
    perProduct: REPORT_PRODUCTS.map((r) => ({
      code: r.code,
      t: byProduct.get(r.code) ?? emptyTotals(),
      salesPromotion: dates.reduce((s, d) => s + spOf(d, r.code), 0),
    })).filter((r) => r.t.orders || r.salesPromotion),
  };
}

const pctOf = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 10000) / 100 : null);

export function promoReportSheet(r: PromoReport): XlsxSheet {
  return {
    name: `Omset & Promo ${r.month}`,
    columns: [
      { header: 'Tanggal', width: 12 },
      { header: 'Closing', width: 9, money: true },
      { header: 'Box', width: 9, money: true },
      { header: 'Omset', width: 14, money: true },
      { header: 'Diskon Ongkir', width: 14, money: true },
      { header: '% Diskon / Omset', width: 10 },
      { header: 'Free Produk (pcs)', width: 10, money: true },
      { header: 'Hadiah (pcs)', width: 10, money: true },
      { header: 'Sales Promotion (Progres)', width: 16, money: true },
    ],
    rows: r.days.map((d) => [
      d.date,
      d.t.closing,
      d.t.qty,
      d.t.omset,
      d.t.diskon,
      pctOf(d.t.diskon, d.t.omset),
      d.t.freeProduk,
      d.t.hadiah,
      d.salesPromotion || null,
    ]),
  };
}

// ---------- Biaya CRM Harian ----------

export interface CostDayRow {
  date: string;
  auto: DayTotals; // diskon ongkir, free produk, hadiah dari data transaksi CRM
  manual: Record<string, number>; // per kategori biaya lain
  manualTotal: number;
  total: number; // diskon ongkir + biaya lain (rupiah)
}

export interface CostReport {
  month: string;
  days: CostDayRow[];
  records: CostRecord[];
  auto: DayTotals;
  manual: Record<string, number>;
  manualTotal: number;
  total: number;
}

export async function costReport(ds: Dataset, month: string): Promise<CostReport> {
  const [from] = monthRange(month);
  const until = untilOf(month);
  const [orders, records] = await Promise.all([loadCrmOrders(ds, from, until), listCosts(month)]);
  const byDay = totalsBy(orders, (o) => o.date);
  const manualBy = new Map<string, Record<string, number>>();
  for (const c of records) {
    const m = manualBy.get(c.tanggal) ?? {};
    m[c.kategori] = (m[c.kategori] ?? 0) + c.jumlah;
    manualBy.set(c.tanggal, m);
  }
  // Biaya manual bisa dicatat untuk tanggal yang belum lewat (mis. langganan dibayar di muka): ikut ditampilkan.
  const dates = [...new Set([...monthDays(month, until), ...records.map((c) => c.tanggal)])].sort().reverse();
  const days = dates.map((date) => {
    const manual = manualBy.get(date) ?? {};
    const manualTotal = Object.values(manual).reduce((s, v) => s + v, 0);
    const auto = byDay.get(date) ?? emptyTotals();
    return { date, auto, manual, manualTotal, total: auto.diskon + manualTotal };
  });
  const manual: Record<string, number> = {};
  for (const d of days) for (const [k, v] of Object.entries(d.manual)) manual[k] = (manual[k] ?? 0) + v;
  const manualTotal = Object.values(manual).reduce((s, v) => s + v, 0);
  const auto = sumTotals(days.map((d) => d.auto));
  return { month, days, records, auto, manual, manualTotal, total: auto.diskon + manualTotal };
}

export function costReportSheets(r: CostReport): XlsxSheet[] {
  return [
    {
      name: `Biaya CRM ${r.month}`,
      columns: [
        { header: 'Tanggal', width: 12 },
        { header: 'Voucher / Diskon Ongkir', width: 14, money: true },
        { header: 'Free Produk (pcs)', width: 10, money: true },
        { header: 'Hadiah (pcs)', width: 10, money: true },
        ...COST_CATEGORIES.map((c) => ({ header: c, width: 12, money: true })),
        { header: 'Total Biaya (Rp)', width: 14, money: true },
      ],
      rows: r.days.map((d) => [d.date, d.auto.diskon, d.auto.freeProduk, d.auto.hadiah, ...COST_CATEGORIES.map((c) => d.manual[c] ?? null), d.total]),
    },
    {
      name: 'Biaya Lain (manual)',
      columns: [
        { header: 'Tanggal', width: 12 },
        { header: 'Kategori', width: 14 },
        { header: 'Jumlah', width: 14, money: true },
        { header: 'Keterangan', width: 36 },
        { header: 'Dicatat Oleh', width: 14 },
      ],
      rows: r.records.map((c) => [c.tanggal, c.kategori, c.jumlah, c.keterangan, c.by]),
    },
  ];
}

// ---------- Performa Blast CRM ----------

export interface BlastDayRow {
  date: string;
  data: number; // data ter-blast (Jadwal Blasting)
  blasts: number; // kegiatan blast
  t: DayTotals; // closing / box / omset CRM
  spend: number; // diskon ongkir + biaya lain manual (hanya untuk "semua produk")
}

export interface BlastReport {
  month: string;
  produk: string;
  days: BlastDayRow[];
  data: number;
  blasts: number;
  t: DayTotals;
  spend: number;
  perProduct: { code: string; data: number; t: DayTotals }[];
}

/** Produk di Jadwal Blasting -> produk laporan (Pheno Body & G'Nait masuk "Produk lain"). */
const blastProductOf = (code: string) => (['GM', 'GMP', 'GMPLUS', 'SEREAL'].includes(code) ? code : 'LAIN');

export async function blastReport(ds: Dataset, month: string, produk: string): Promise<BlastReport> {
  const [from] = monthRange(month);
  const until = untilOf(month);
  const [orders, blasts, cost] = await Promise.all([loadCrmOrders(ds, from, until), listBlasts(from, until), costReport(ds, month)]);
  const scopedOrders = orders.filter((o) => !produk || reportProductOf(o.product) === produk);
  const scopedBlasts = blasts.filter((b) => !produk || blastProductOf(b.produk) === produk);
  const byDay = totalsBy(scopedOrders, (o) => o.date);
  const costBy = new Map(cost.days.map((d) => [d.date, d]));
  const days = monthDays(month, until).map((date) => {
    const list = scopedBlasts.filter((b) => b.tanggal === date);
    const t = byDay.get(date) ?? emptyTotals();
    const c = costBy.get(date);
    // Biaya lain manual tidak per produk, jadi hanya dihitung saat melihat semua produk.
    const spend = produk ? t.diskon : (c?.total ?? t.diskon);
    return { date, data: list.reduce((s, b) => s + b.terblast, 0), blasts: list.length, t, spend };
  });
  const byProduct = totalsBy(orders, (o) => reportProductOf(o.product));
  return {
    month,
    produk,
    days,
    data: days.reduce((s, d) => s + d.data, 0),
    blasts: days.reduce((s, d) => s + d.blasts, 0),
    t: sumTotals(days.map((d) => d.t)),
    spend: days.reduce((s, d) => s + d.spend, 0),
    perProduct: REPORT_PRODUCTS.map((r) => ({
      code: r.code,
      data: blasts.filter((b) => blastProductOf(b.produk) === r.code).reduce((s, b) => s + b.terblast, 0),
      t: byProduct.get(r.code) ?? emptyTotals(),
    })).filter((r) => r.data || r.t.orders),
  };
}

export function blastReportSheet(r: BlastReport): XlsxSheet {
  return {
    name: `Performa Blast ${r.month}`,
    columns: [
      { header: 'Tanggal', width: 12 },
      { header: 'Kegiatan Blast', width: 9, money: true },
      { header: 'Data Ter-blast', width: 11, money: true },
      { header: 'Closing', width: 9, money: true },
      { header: 'CR (%)', width: 8 },
      { header: 'Box', width: 8, money: true },
      { header: 'Up Sell', width: 8 },
      { header: 'Omset', width: 14, money: true },
      { header: 'Spend', width: 14, money: true },
      { header: 'CPA (%)', width: 8 },
    ],
    rows: r.days.map((d) => [
      d.date,
      d.blasts,
      d.data,
      d.t.closing,
      pctOf(d.t.closing, d.data),
      d.t.qty,
      d.t.closing ? Math.round((d.t.qty / d.t.closing) * 100) / 100 : null,
      d.t.omset,
      d.spend,
      pctOf(d.spend, d.t.omset),
    ]),
  };
}

