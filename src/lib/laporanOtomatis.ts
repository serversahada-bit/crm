// Laporan harian otomatis dari data (tanpa input manual): Omset & Promo, Performa Blast.
// Halaman dan export Excel memakai fungsi yang sama agar angkanya selalu sama.
import { listRange as listBlasts } from './blasting';
import { CrmOrder, DayTotals, emptyTotals, loadCrmOrders, sumTotals, totalsBy } from './crmOrders';
import type { Dataset } from './dataset';
import type { ProductCode } from './normalize';
import { loadCosRange } from './progresSheet';
import type { DateRange } from './range';
import type { OwnFilter } from './scope';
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

/** Batas akhir laporan: akhir rentang, atau hari ini bila rentang masih berjalan. */
function untilOf(r: DateRange): string {
  const today = todayWib();
  return r.sampai < today ? r.sampai : today;
}

/** Semua tanggal from..until (inklusif), terbaru dulu. */
export function datesDesc(from: string, until: string): string[] {
  const out: string[] = [];
  for (let d = until; d >= from && out.length < 3700; d = new Date(Date.parse(`${d}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10)) out.push(d);
  return out;
}

/** Label laporan untuk nama sheet / file: "YYYY-MM" bila tepat satu bulan, selain itu "dari_sampai". */
export function rangeLabel(r: DateRange): string {
  const [first, last] = monthRange(r.dari.slice(0, 7));
  return r.dari === first && r.sampai === last ? r.dari.slice(0, 7) : `${r.dari}_${r.sampai}`;
}

// ---------- Omset & Promo Harian ----------

export interface PromoDayRow {
  date: string;
  t: DayTotals;
  salesPromotion: number; // dari file Progres (pembanding)
}

/** Rekap satu item hadiah / free produk dari kolom hadiah. */
export interface GiftRekap {
  name: string;
  product: boolean; // free produk (Gamamilk dll.), selain itu merchandise
  orders: number;
  qty: number; // pcs
}

export interface PromoReport {
  month: string;
  produk: string; // '' = semua produk
  days: PromoDayRow[];
  total: DayTotals;
  totalSalesPromotion: number;
  perProduct: { code: string; t: DayTotals; salesPromotion: number }[];
  gifts: GiftRekap[]; // urut pcs terbanyak
}

/** Jumlahkan hadiah per nama item (huruf besar/kecil dan spasi berlebih diabaikan). */
function giftRekap(orders: CrmOrder[]): GiftRekap[] {
  const map = new Map<string, GiftRekap>();
  for (const o of orders) {
    for (const g of o.gifts) {
      const name = g.name.replace(/\s+/g, ' ').trim();
      const key = name.toLowerCase();
      let r = map.get(key);
      if (!r) map.set(key, (r = { name, product: g.product, orders: 0, qty: 0 }));
      r.orders++;
      r.qty += g.qty;
    }
  }
  return [...map.values()].sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name));
}

export async function promoReport(ds: Dataset, range: DateRange, produk: string, own: OwnFilter | null = null): Promise<PromoReport> {
  const from = range.dari;
  const until = untilOf(range);
  const month = rangeLabel(range);
  const [allOrders, cosAll] = await Promise.all([loadCrmOrders(ds, from, until), loadCosRange(from, until)]);
  // CS: hanya order miliknya; angka sales promo dari file Progres (tingkat tim) tidak ditampilkan.
  const orders = own ? allOrders.filter(own.order) : allOrders;
  const cos = own ? new Map() : cosAll;
  const inScope = (o: CrmOrder) => !produk || reportProductOf(o.product) === produk;
  const scoped = orders.filter(inScope);
  const byDay = totalsBy(scoped, (o) => o.date);
  const spOf = (date: string, code: string) =>
    REPORT_PRODUCTS.filter((r) => !code || r.code === code).reduce((s, r) => s + (cos.get(`${date}|${r.codes[0]}`)?.salesPromotion ?? 0), 0);
  const days = datesDesc(from, until).map((date) => ({ date, t: byDay.get(date) ?? emptyTotals(), salesPromotion: spOf(date, produk) }));
  const byProduct = totalsBy(orders, (o) => reportProductOf(o.product));
  const dates = datesDesc(from, until);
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
    gifts: giftRekap(scoped),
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
      { header: 'Retur (order)', width: 9, money: true },
      { header: 'Retur (Rp)', width: 13, money: true },
      { header: 'Omset Bersih', width: 14, money: true },
      { header: 'Ongkir', width: 13, money: true },
      { header: 'Biaya Penanganan COD', width: 13, money: true },
      { header: 'Voucher Ongkir', width: 14, money: true },
      { header: '% Ditanggung Voucher', width: 11 },
      { header: '% Voucher / Omset', width: 10 },
      { header: 'Cashback', width: 12, money: true },
      { header: 'Free Produk (pcs)', width: 10, money: true },
      { header: 'Hadiah (pcs)', width: 10, money: true },
      { header: 'Sales Promotion (Progres)', width: 16, money: true },
    ],
    rows: r.days.map((d) => [
      d.date,
      d.t.closing,
      d.t.qty,
      d.t.omset,
      d.t.retur,
      d.t.returOmset,
      d.t.omset - d.t.returOmset,
      d.t.ongkir,
      d.t.fee,
      d.t.diskon,
      pctOf(d.t.diskon, d.t.ongkir + d.t.fee),
      pctOf(d.t.diskon, d.t.omset),
      d.t.cashback || null,
      d.t.freeProduk,
      d.t.hadiah,
      d.salesPromotion || null,
    ]),
  };
}

/** Sheet rekap hadiah per item (free produk & merchandise) untuk export Omset & Promo. */
export function giftRekapSheet(r: PromoReport): XlsxSheet {
  const total = (product: boolean) => r.gifts.filter((g) => g.product === product).reduce((s, g) => s + g.qty, 0);
  return {
    name: `Rekap Hadiah ${r.month}`,
    columns: [
      { header: 'Jenis', width: 14 },
      { header: 'Item', width: 45 },
      { header: 'Order', width: 9, money: true },
      { header: 'Pcs', width: 9, money: true },
    ],
    rows: [
      ...r.gifts.map((g) => [g.product ? 'Free produk' : 'Hadiah', g.name, g.orders, g.qty]),
      ['Total free produk', '', null, total(true)],
      ['Total hadiah', '', null, total(false)],
    ],
  };
}

// ---------- Performa Blast CRM ----------

export interface BlastDayRow {
  date: string;
  data: number; // data ter-blast (Jadwal Blasting)
  blasts: number; // kegiatan blast
  t: DayTotals; // closing / box / omset CRM
  spend: number; // voucher / diskon ongkir + cashback (biaya promo dari data transaksi)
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

export async function blastReport(ds: Dataset, range: DateRange, produk: string, own: OwnFilter | null = null): Promise<BlastReport> {
  const from = range.dari;
  const until = untilOf(range);
  const month = rangeLabel(range);
  const [allOrders, allBlasts] = await Promise.all([loadCrmOrders(ds, from, until), listBlasts(from, until)]);
  const orders = own ? allOrders.filter(own.order) : allOrders;
  const blasts = own ? allBlasts.filter((b) => own.cs(b.cs)) : allBlasts;
  const scopedOrders = orders.filter((o) => !produk || reportProductOf(o.product) === produk);
  const scopedBlasts = blasts.filter((b) => !produk || blastProductOf(b.produk) === produk);
  const byDay = totalsBy(scopedOrders, (o) => o.date);
  const days = datesDesc(from, until).map((date) => {
    const list = scopedBlasts.filter((b) => b.tanggal === date);
    const t = byDay.get(date) ?? emptyTotals();
    return { date, data: list.reduce((s, b) => s + b.terblast, 0), blasts: list.length, t, spend: t.diskon + t.cashback };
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

