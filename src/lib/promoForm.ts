// Omset & biaya promo harian per produk (dulu dicatat manual di Google Sheet).
// Konstanta & perhitungan di sini aman dipakai di browser; akses database ada di promo.ts.

export const PROMO_PRODUCTS = [
  { code: 'GM', label: 'Gamamilk' },
  { code: 'GMP', label: 'Gamamilk Premium' },
  { code: 'GMPLUS', label: 'Gamamilk Plus' },
  { code: 'SEREAL', label: 'Gamamilk Sereal' },
] as const;

/** Urutan kolom sama dengan sheet lama, dipakai juga saat impor. */
export const PROMO_FIELDS = [
  { key: 'omset', label: 'Omset' },
  { key: 'voucher_ongkir', label: 'Voucher Ongkir' },
  { key: 'ongkir', label: 'Ongkir' },
  { key: 'free_produk', label: 'Free Produk' },
  { key: 'hadiah', label: 'Hadiah' },
  { key: 'cashback', label: 'Cashback' },
] as const;

export type PromoProduct = (typeof PROMO_PRODUCTS)[number]['code'];
export type PromoField = (typeof PROMO_FIELDS)[number]['key'];
export type PromoValues = Record<PromoField, number>;
/** Isian satu tanggal: angka per produk. */
export type PromoDay = Record<PromoProduct, PromoValues>;

/** Satu baris data: satu produk pada satu tanggal. */
export interface PromoRecord {
  tanggal: string;
  produk: PromoProduct;
  values: PromoValues;
  by: string; // terakhir diubah oleh
  at: string; // "YYYY-MM-DD HH:MM:SS"
}

/** Semua produk satu tanggal (dipakai form untuk tahu produk mana yang sudah diisi). */
export interface PromoEntry {
  tanggal: string;
  day: PromoDay;
  products: PromoProduct[]; // produk yang sudah diisi
}

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Tanggal pertama & terakhir bulan "YYYY-MM", untuk query rentang tanggal. */
export function monthRange(month: string): [string, string] {
  const [y, m] = month.split('-').map(Number);
  return [`${month}-01`, new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)];
}

export function emptyValues(): PromoValues {
  return { omset: 0, voucher_ongkir: 0, ongkir: 0, free_produk: 0, hadiah: 0, cashback: 0 };
}

export function emptyDay(): PromoDay {
  return { GM: emptyValues(), GMP: emptyValues(), GMPLUS: emptyValues(), SEREAL: emptyValues() };
}

/** "Rp6.718.000", "6.718.000", "6718000" -> 6718000. Angka di belakang koma (sen) diabaikan. */
export function parseMoney(raw: string): number {
  const n = Number(raw.split(',')[0].replace(/\D/g, ''));
  return Number.isSafeInteger(n) ? n : 0;
}

/** Pecah satu baris CSV / hasil copy dari Google Sheet (dipisah tab) menjadi sel. */
export function splitSheetLine(line: string): string[] {
  if (line.includes('\t')) return line.split('\t');
  const cells: string[] = [];
  let cell = '';
  let quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (ch === ',' && !quoted) {
      cells.push(cell);
      cell = '';
    } else cell += ch;
  }
  cells.push(cell);
  return cells;
}

/** "2026-10-05", "5/10/2026", atau (bila `month` diisi) "5" -> "2026-10-05". Selain itu null. */
/** Nama bulan Indonesia & Inggris (lengkap / singkatan, 3 huruf pertama) -> 1-12. */
const MONTH_NAMES: Record<string, number> = {
  jan: 1, feb: 2, peb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7, agu: 8, agt: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, nop: 11, des: 12, dec: 12,
};

/**
 * Tanggal dari sel sheet -> "YYYY-MM-DD", atau null. Dikenali: 2026-12-04, 04/12/2026, 4-12-2026, 4.12.26, "4 Desember 2026",
 * "Jumat, 4 Des 2026", "04-Dec-2026", "4 Desember" (tahun dari `month`), dan angka hari saja bila `month` ("YYYY-MM") diisi.
 */
export function parseSheetDate(raw: string, month?: string): string | null {
  const s = raw.trim().replace(/^[A-Za-z']+,\s*/, ''); // buang nama hari, mis. "Jumat, "
  const fallbackYear = month ? Number(month.slice(0, 4)) : null;
  const year = (y: string | undefined) => (y ? (y.length === 2 ? 2000 + Number(y) : Number(y)) : fallbackYear);
  let iso: string | null = null;
  const build = (y: number | null, m: number, d: number) =>
    y && m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : null;
  if (DATE_RE.test(s)) iso = s;
  else if (month && /^\d{1,2}$/.test(s)) iso = `${month}-${s.padStart(2, '0')}`;
  else {
    const num = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/);
    const named = s.match(/^(\d{1,2})[\s.-]+([A-Za-z]{3,})\.?(?:[\s.-]+(\d{4}|\d{2}))?$/);
    if (num) iso = build(year(num[3]), Number(num[2]), Number(num[1]));
    else if (named && MONTH_NAMES[named[2].slice(0, 3).toLowerCase()]) {
      iso = build(year(named[3]), MONTH_NAMES[named[2].slice(0, 3).toLowerCase()], Number(named[1]));
    }
  }
  if (!iso) return null;
  const d = new Date(iso);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(iso) ? iso : null;
}

export function sumValues(list: PromoValues[]): PromoValues {
  const total = emptyValues();
  for (const v of list) for (const f of PROMO_FIELDS) total[f.key] += v[f.key];
  return total;
}

export function dayTotal(day: PromoDay): PromoValues {
  return sumValues(PROMO_PRODUCTS.map((p) => day[p.code]));
}

export function toEntry(tanggal: string, records: PromoRecord[]): PromoEntry {
  const entry: PromoEntry = { tanggal, day: emptyDay(), products: [] };
  for (const r of records) {
    if (r.tanggal !== tanggal) continue;
    entry.day[r.produk] = r.values;
    entry.products.push(r.produk);
  }
  return entry;
}

export function isEmptyValues(v: PromoValues): boolean {
  return PROMO_FIELDS.every((f) => v[f.key] === 0);
}

export function isPromoProduct(code: string): code is PromoProduct {
  return PROMO_PRODUCTS.some((p) => p.code === code);
}
