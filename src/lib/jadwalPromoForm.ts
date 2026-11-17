// Jadwal promo CRM (dulu di Google Sheet "Jadwal Promo CRM 2026", satu tab per bulan, blok per produk).
// Konstanta & perhitungan di sini aman dipakai di browser; akses database ada di jadwalPromo.ts.

export const JP_PRODUCTS = [
  { code: 'GM', label: 'Gamamilk Reguler' },
  { code: 'GMP', label: 'Gamamilk Premium' },
  { code: 'GMPLUS', label: 'Gamamilk Plus' },
  { code: 'SEREAL', label: 'Gamamilk Sereal' },
  { code: 'GNAIT', label: "G'Nait" },
  { code: 'PHENO', label: 'Pheno Body' },
] as const;
export type JpProduct = (typeof JP_PRODUCTS)[number]['code'];

/** Kolom "Value Creation" di sheet. */
export const VALUE_CREATION = ['Ekonomis/Moneter', 'Fungsi', 'Sosial', 'Psikologi'] as const;

export interface JadwalPromoRecord {
  id: number;
  bulan: string; // "YYYY-MM"
  tanggal: string; // tanggal mulai blast "YYYY-MM-DD", '' = promo all day
  produk: JpProduct;
  promo: string; // jenis / hadiah promo
  program: string;
  peruntukan: string;
  dataBulan: string;
  keterangan: string;
  jadwalDesain: string; // jadwal order desain & copywriting
  jumlahBonus: number | null;
  sisaBonus: number | null;
  alamat: number; // capaian alamat (closing)
  box: number; // capaian box
  valueCreation: string[];
  evaluasi: string;
  by: string;
  at: string;
}

export type JadwalPromoInput = Omit<JadwalPromoRecord, 'id' | 'by' | 'at'>;

export function isJpProduct(code: string): code is JpProduct {
  return JP_PRODUCTS.some((p) => p.code === code);
}

export function jpProductLabel(code: string): string {
  return JP_PRODUCTS.find((p) => p.code === code)?.label ?? code;
}

/** Up sell = box per alamat; null bila belum ada capaian. */
export function promoUpsell(v: { alamat: number; box: number }): number | null {
  return v.alamat > 0 ? v.box / v.alamat : null;
}

export function sumCapaian(list: { alamat: number; box: number }[]): { alamat: number; box: number } {
  return list.reduce((t, r) => ({ alamat: t.alamat + r.alamat, box: t.box + r.box }), { alamat: 0, box: 0 });
}
