// Performa blast CRM per hari (dulu tab "PERFORMA BLAST CRM" di Google Sheet Progres Gamamilk).
// Konstanta & perhitungan di sini aman dipakai di browser; akses database ada di performaBlast.ts.
import { JP_PRODUCTS, JpProduct } from './jadwalPromoForm';
import { parseSheetDate, splitSheetLine } from './promoForm';

/** Produk sama dengan Jadwal Promo (Gamamilk Reguler, Premium, Plus, Sereal, G'Nait, Pheno Body). */
export const PB_PRODUCTS = JP_PRODUCTS;
export type PbProduct = JpProduct;

/** Komponen biaya (spend marketing) blast. */
export const SPEND_FIELDS = [
  { key: 'costChat', label: 'Cost Chat' },
  { key: 'ongkir', label: 'Ongkir' },
  { key: 'promoHadiah', label: 'Promo Hadiah' },
  { key: 'promoCb', label: 'Promo Cashback' },
  { key: 'freeProduk', label: 'Free Produk' },
] as const;

/** Hasil blast. */
export const RESULT_FIELDS = [
  { key: 'data', label: 'Data' },
  { key: 'closing', label: 'Closing' },
  { key: 'box', label: 'Box' },
  { key: 'omset', label: 'Omset' },
] as const;

export type SpendKey = (typeof SPEND_FIELDS)[number]['key'];
export type ResultKey = (typeof RESULT_FIELDS)[number]['key'];
export type BlastValues = Record<SpendKey | ResultKey, number>;

export interface PerformaRecord {
  id: number;
  tanggal: string;
  produk: PbProduct;
  values: BlastValues;
  catatan: string;
  by: string;
  at: string;
}

export function emptyBlastValues(): BlastValues {
  return { costChat: 0, ongkir: 0, promoHadiah: 0, promoCb: 0, freeProduk: 0, data: 0, closing: 0, box: 0, omset: 0 };
}

export function sumBlastValues(list: BlastValues[]): BlastValues {
  const total = emptyBlastValues();
  for (const v of list) for (const k of Object.keys(total) as (keyof BlastValues)[]) total[k] += v[k];
  return total;
}

export const totalSpend = (v: BlastValues) => SPEND_FIELDS.reduce((s, f) => s + v[f.key], 0);
/** CR = closing ÷ data yang di-blast. */
export const blastCr = (v: BlastValues) => (v.data > 0 ? v.closing / v.data : null);
/** Up sell = box ÷ closing. */
export const blastUpsell = (v: BlastValues) => (v.closing > 0 ? v.box / v.closing : null);
/** CPA di sheet = total spend ÷ omset (rasio biaya terhadap omset). */
export const blastCpa = (v: BlastValues) => (v.omset > 0 ? totalSpend(v) / v.omset : null);

/**
 * Angka dari sheet: "Rp208.119,17", "208119.17", "1.234.500", "1,234,567.5", "11,4" -> dibulatkan.
 * Ada titik & koma: yang terakhir adalah desimal. Hanya satu pemisah yang muncul sekali: desimal bila
 * digit sesudahnya bukan 3 (mis. "11,4", "208119.17"); selain itu pemisah ribuan ("1.234").
 */
export function parseAmount(raw: string): number {
  return Math.round(parseNumber(raw) ?? 0);
}

/** Seperti parseAmount tapi desimalnya dipertahankan; null bila sel kosong / bukan angka. */
export function parseNumber(raw: string): number | null {
  const s = raw.replace(/[^\d.,]/g, '');
  if (!s) return null;
  const dots = s.split('.').length - 1;
  const commas = s.split(',').length - 1;
  let dec: '.' | ',' | null = null;
  if (dots && commas) dec = s.lastIndexOf('.') > s.lastIndexOf(',') ? '.' : ',';
  else if (dots + commas === 1) {
    const sep = dots ? '.' : ',';
    if (s.length - s.lastIndexOf(sep) - 1 !== 3) dec = sep;
  }
  const cut = dec ? s.lastIndexOf(dec) : s.length;
  const n = Number(`${s.slice(0, cut).replace(/[.,]/g, '') || '0'}.${dec ? s.slice(cut + 1) : '0'}`);
  return Number.isFinite(n) ? n : null;
}

/**
 * Baris tempelan dari tab PERFORMA BLAST CRM: TANGGAL | COST CHAT | ONGKIR | PROMO HADIAH | PROMO CB | FREE PRODUK | TOTAL |
 * DATA | CLOSING | CR | BOX | UPSELL | OMSET | CPA. Kolom TOTAL, CR, UPSELL, CPA diabaikan (dihitung ulang).
 */
export function parsePerformaSheet(text: string): { rows: { tanggal: string; values: BlastValues }[]; skipped: number } {
  const rows: { tanggal: string; values: BlastValues }[] = [];
  let skipped = 0;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const c = splitSheetLine(line).map((x) => x.trim());
    const tanggal = parseSheetDate(c[0] ?? '');
    if (!tanggal) {
      if (!/tanggal|spend|cost|total/i.test(line)) skipped += 1; // baris judul tidak dihitung
      continue;
    }
    const n = (i: number) => parseAmount(c[i] ?? '');
    const values: BlastValues = {
      costChat: n(1),
      ongkir: n(2),
      promoHadiah: n(3),
      promoCb: n(4),
      freeProduk: n(5),
      data: n(7),
      closing: n(8),
      box: n(10),
      omset: n(12),
    };
    if (Object.values(values).every((v) => v === 0)) {
      skipped += 1;
      continue;
    }
    rows.push({ tanggal, values });
  }
  return { rows, skipped };
}
