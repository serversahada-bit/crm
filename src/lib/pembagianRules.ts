// Aturan pembagian per anggota tim CRM: wilayah customer (Indonesia / Hong Kong) dan produk order pertama yang diterima.
// File ini tanpa akses database, jadi aman dipakai di komponen browser (form pengaturan anggota).
import type { ProductCode } from './normalize';

export type Wilayah = 'semua' | 'ID' | 'HK';
export const WILAYAH: { value: Wilayah; label: string }[] = [
  { value: 'semua', label: 'Semua wilayah' },
  { value: 'ID', label: 'Indonesia saja' },
  { value: 'HK', label: 'Hong Kong saja (no. 852)' },
];
export const isWilayah = (v: string): v is Wilayah => WILAYAH.some((w) => w.value === v);

/** Kategori produk untuk pembagian. GP Eco dipisah dari Gamamilk Plus (di laporan lain keduanya Gamamilk Plus). */
export type RouteProduct = 'GM' | 'GMP' | 'GP' | 'GPE' | 'GMS' | 'LAIN';
export const ROUTE_PRODUCTS: { value: RouteProduct; label: string }[] = [
  { value: 'GM', label: 'GM · Gamamilk' },
  { value: 'GMP', label: 'GMP · Gamamilk Premium' },
  { value: 'GP', label: 'GP · Gamamilk Plus' },
  { value: 'GPE', label: 'GPE · Gamamilk Plus Eco' },
  { value: 'GMS', label: 'GMS · Gamamilk Sereal' },
  { value: 'LAIN', label: 'Produk lain (Etacefit, Pheno Body, Gnait, ...)' },
];
export const isRouteProduct = (v: string): v is RouteProduct => ROUTE_PRODUCTS.some((p) => p.value === v);

/** Kategori pembagian dari produk order pertama; `eco` = nama barang memuat "ECO" (Gamamilk Plus Eco). */
export function routeProductOf(product: ProductCode, eco: boolean): RouteProduct {
  if (product === 'GM') return 'GM';
  if (product === 'GMP') return 'GMP';
  if (product === 'GMPLUS') return eco ? 'GPE' : 'GP';
  if (product === 'SEREAL') return 'GMS';
  return 'LAIN';
}

export const wilayahOf = (phone: string): 'ID' | 'HK' => (phone.startsWith('852') ? 'HK' : 'ID');

export interface MemberRule {
  wilayah: Wilayah;
  produk: RouteProduct[]; // kosong = semua produk
}

export const matchesWilayah = (m: MemberRule, wilayah: 'ID' | 'HK') => m.wilayah === 'semua' || m.wilayah === wilayah;
export const matchesRule = (m: MemberRule, wilayah: 'ID' | 'HK', produk: RouteProduct) =>
  matchesWilayah(m, wilayah) && (m.produk.length === 0 || m.produk.includes(produk));

/** Ringkasan aturan, mis. "HK · semua produk" atau "GMS, GPE, GP". */
export function ruleLabel(m: MemberRule): string {
  const produk = m.produk.length ? m.produk.join(', ') : 'semua produk';
  return m.wilayah === 'semua' ? produk : `${m.wilayah === 'HK' ? 'Hong Kong' : 'Indonesia'} · ${produk}`;
}
