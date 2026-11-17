// Progres harian CS (dulu di Google Sheet "PROGRES ALL PRODUK CS"): leads, alamat (closing), dan box per CS per produk.
// Konstanta & perhitungan di sini aman dipakai di browser; akses database ada di progres.ts.
import { PROMO_PRODUCTS } from './promoForm';

export const PROGRES_TEAMS = [
  { code: 'CSO', label: 'CSO' },
  { code: 'CRM', label: 'CRM' },
] as const;

export const PROGRES_PRODUCTS = [...PROMO_PRODUCTS, { code: 'GNAIT', label: "G'Nait" }] as const;

export const PROGRES_FIELDS = [
  { key: 'leads', label: 'Leads' },
  { key: 'alamat', label: 'Alamat' },
  { key: 'box', label: 'Box' },
] as const;

export type ProgresTeam = (typeof PROGRES_TEAMS)[number]['code'];
export type ProgresProduct = (typeof PROGRES_PRODUCTS)[number]['code'];
export type ProgresField = (typeof PROGRES_FIELDS)[number]['key'];
export type ProgresValues = Record<ProgresField, number>;

export interface ProgresRecord {
  id: number;
  tanggal: string;
  tim: ProgresTeam;
  nama: string;
  produk: ProgresProduct;
  values: ProgresValues;
  by: string; // terakhir diubah oleh
  at: string; // "YYYY-MM-DD HH:MM:SS"
}

export function emptyProgres(): ProgresValues {
  return { leads: 0, alamat: 0, box: 0 };
}

export function sumProgres(list: ProgresValues[]): ProgresValues {
  const total = emptyProgres();
  for (const v of list) for (const f of PROGRES_FIELDS) total[f.key] += v[f.key];
  return total;
}

/** CR = alamat / leads; null bila leads belum diisi (tim CRM tidak mencatat leads). */
export function conversionRate(v: ProgresValues): number | null {
  return v.leads > 0 ? v.alamat / v.leads : null;
}

/** Up sell = rata-rata box per alamat (closing). */
export function upSell(v: ProgresValues): number | null {
  return v.alamat > 0 ? v.box / v.alamat : null;
}

export function isProgresTeam(code: string): code is ProgresTeam {
  return PROGRES_TEAMS.some((t) => t.code === code);
}

export function isProgresProduct(code: string): code is ProgresProduct {
  return PROGRES_PRODUCTS.some((p) => p.code === code);
}

export function progresProductLabel(code: string): string {
  return PROGRES_PRODUCTS.find((p) => p.code === code)?.label ?? code;
}
