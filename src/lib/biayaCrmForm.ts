// Biaya CRM harian Gamamilk (dulu dicatat manual di Google Sheet "Progres ... Gamamilk").
// Konstanta & perhitungan di sini aman dipakai di browser; akses database ada di biayaCrm.ts.

export const BIAYA_FIELDS = [
  { key: 'biaya_crm', label: 'CRM/CSO' },
  { key: 'free_produk', label: 'Free Produk' },
  { key: 'ongkir', label: 'Ongkir' },
] as const;

/** Bagian ongkir yang dihitung terpisah di sheet (kolom "60%"). */
export const ONGKIR_SHARE = 0.6;

export type BiayaField = (typeof BIAYA_FIELDS)[number]['key'];
export type BiayaValues = Record<BiayaField, number>;

export interface BiayaRecord {
  id: number;
  tanggal: string;
  keterangan: string;
  values: BiayaValues;
  by: string; // terakhir diubah oleh
  at: string; // "YYYY-MM-DD HH:MM:SS"
}

export function emptyBiaya(): BiayaValues {
  return { biaya_crm: 0, free_produk: 0, ongkir: 0 };
}

export function biayaTotal(v: BiayaValues): number {
  return v.biaya_crm + v.free_produk + v.ongkir;
}

export function ongkirShare(v: BiayaValues): number {
  return Math.round(v.ongkir * ONGKIR_SHARE);
}
