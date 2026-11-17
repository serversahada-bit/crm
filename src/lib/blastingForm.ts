// Jadwal blasting WA per CS (dulu di Google Sheet "JADWAL BLASTING", satu tab per CS).
// Konstanta & perhitungan di sini aman dipakai di browser; akses database ada di blasting.ts.

/** Pilihan "Tipe Blasting" sesuai daftar di sheet. */
export const BLAST_TYPES = ['Promo', 'Last Call', 'Pain Point', 'Ritme'] as const;

/** Saran isian "Ritme" (hanya untuk tipe Ritme); boleh diketik bebas. */
export const BLAST_RITME = ['Resi', 'Keunggulan Produk', 'Tanya Kabar', 'Testimoni', 'Fear'] as const;

export const BLAST_PRODUCTS = [
  { code: 'GM', label: 'Gamamilk' },
  { code: 'GMP', label: 'Gamamilk Premium' },
  { code: 'GMPLUS', label: 'Gamamilk Plus' },
  { code: 'PHENO', label: 'Pheno Body' },
  { code: 'GNAIT', label: "G'Nait" },
] as const;

export type BlastType = (typeof BLAST_TYPES)[number];
export type BlastProduct = (typeof BLAST_PRODUCTS)[number]['code'];

export interface BlastRecord {
  id: number;
  tanggal: string;
  cs: string;
  tipe: BlastType;
  ritme: string;
  produk: BlastProduct;
  data: string; // segmen data yang di-blast, mis. "RO 1 UP SEPT"
  mulai: string; // "HH:MM" atau ''
  selesai: string; // "HH:MM" atau ''
  jumlah: number; // jumlah data
  terblast: number; // data ter-blast
  nomorWa: string; // "MEKARI" atau nomor WA
  feedback: string;
  by: string; // terakhir diubah oleh
  at: string; // "YYYY-MM-DD HH:MM:SS"
}

export interface BlastTotals {
  blast: number; // banyaknya kegiatan blasting
  jumlah: number;
  terblast: number;
}

export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function sumBlast(list: BlastRecord[]): BlastTotals {
  const total: BlastTotals = { blast: list.length, jumlah: 0, terblast: 0 };
  for (const r of list) {
    total.jumlah += r.jumlah;
    total.terblast += r.terblast;
  }
  return total;
}

/** Persentase data yang ter-blast dari jumlah data; null bila jumlah data belum diisi. */
export function deliveryRate(v: { jumlah: number; terblast: number }): number | null {
  return v.jumlah > 0 ? v.terblast / v.jumlah : null;
}

/** "11.43 - 11.46" seperti penulisan jam di sheet. */
export function timeRange(mulai: string, selesai: string): string {
  const dot = (t: string) => t.replace(':', '.');
  if (mulai && selesai) return `${dot(mulai)} - ${dot(selesai)}`;
  return dot(mulai || selesai);
}

export function isBlastType(value: string): value is BlastType {
  return (BLAST_TYPES as readonly string[]).includes(value);
}

export function isBlastProduct(code: string): code is BlastProduct {
  return BLAST_PRODUCTS.some((p) => p.code === code);
}

export function blastProductLabel(code: string): string {
  return BLAST_PRODUCTS.find((p) => p.code === code)?.label ?? code;
}
