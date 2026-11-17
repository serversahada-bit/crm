// Monitoring respon customer per CS (dulu di Google Sheet "Monitoring Respon CRM", satu tab per CS).
// Konstanta & perhitungan di sini aman dipakai di browser; akses database ada di respon.ts.

/** Pilihan "Kategori Chat" sesuai daftar di sheet. */
export const CHAT_CATEGORIES = ['First Contact', 'Discussion', 'Negotiation'] as const;

/** Pilihan produk sesuai daftar di sheet (termasuk customer yang beli lewat TikTok/marketplace). */
export const RESPON_PRODUCTS = [
  { code: 'GM', label: 'GM' },
  { code: 'GMP', label: 'GMP' },
  { code: 'GMPLUS', label: 'GM Plus' },
  { code: 'PB', label: 'PB (Pheno Body)' },
  { code: 'GNAIT', label: "G'Nait" },
  { code: 'GYMOSSA', label: 'Gymossa' },
  { code: 'MP_GM', label: 'Tiktok/MP GM' },
  { code: 'MP_GMP', label: 'Tiktok/MP GMP' },
  { code: 'MP_PB', label: 'Tiktok/MP PB' },
] as const;

/** Saran isian "Rekomendasi Aksi" yang sering dipakai di sheet; boleh diketik bebas. */
export const AKSI_SUGGESTIONS = ['REFERRAL', 'SURVEY RESELLER', 'FOLLOW UP ULANG', 'KIRIM TESTIMONI'] as const;

export type ChatCategory = (typeof CHAT_CATEGORIES)[number];
export type ResponProduct = (typeof RESPON_PRODUCTS)[number]['code'];

export interface ResponRecord {
  id: number;
  tanggal: string;
  cs: string;
  nama: string; // nama customer
  nomor: string; // nomor customer (62...)
  produk: ResponProduct;
  kategori: ChatCategory;
  kendala: string; // isi respon / kendala customer
  aksi: string; // rekomendasi aksi
  autotext: string;
  ditagih: boolean; // ceklist tagih hasil
  hasil: string;
  by: string; // terakhir diubah oleh
  at: string; // "YYYY-MM-DD HH:MM:SS"
}

export interface ResponTotals {
  respon: number;
  perKategori: Record<ChatCategory, number>;
  ditagih: number;
  adaHasil: number;
}

export function sumRespon(list: ResponRecord[]): ResponTotals {
  const total: ResponTotals = {
    respon: list.length,
    perKategori: Object.fromEntries(CHAT_CATEGORIES.map((k) => [k, 0])) as Record<ChatCategory, number>,
    ditagih: 0,
    adaHasil: 0,
  };
  for (const r of list) {
    total.perKategori[r.kategori] += 1;
    if (r.ditagih) total.ditagih += 1;
    if (r.hasil) total.adaHasil += 1;
  }
  return total;
}

/** Nomor WA dirapikan: hanya angka, awalan 0 / 8 diubah ke 62. */
export function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

export function isChatCategory(value: string): value is ChatCategory {
  return (CHAT_CATEGORIES as readonly string[]).includes(value);
}

export function isResponProduct(code: string): code is ResponProduct {
  return RESPON_PRODUCTS.some((p) => p.code === code);
}

export function responProductLabel(code: string): string {
  return RESPON_PRODUCTS.find((p) => p.code === code)?.label ?? code;
}
