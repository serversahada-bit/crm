// Angka dari file "Progres <Bulan> <Produk> <Tahun>" yang diimpor ke database (tabel data_cos_harian, data_crm_cs).
// Dipakai sebagai pembanding / pelengkap data transaksi, mis. total sales promotion dan leads CS akuisisi.
import type { RowDataPacket } from 'mysql2';
import { sourcePool } from './db';
import type { ProductCode } from './normalize';
import { monthRange } from './promoForm';

/** Nama produk di file Progres -> kode produk aplikasi. */
export function progresProduct(name: string): ProductCode {
  const s = name.toUpperCase();
  if (s.includes('PREMIUM')) return 'GMP';
  if (s.includes('PLUS')) return 'GMPLUS';
  if (s.includes('SEREAL')) return 'SEREAL';
  if (s.includes('NAIT')) return 'GNAIT';
  if (s.includes('PHENO')) return 'PB';
  return 'GM';
}

export interface CosDay {
  salesPromotion: number; // spend sales promotion (semua tim)
  omsetCrm: number;
}

/** data_cos_harian satu bulan: "tanggal|kode produk" -> angka. Kosong bila file Progres bulan itu belum diimpor. */
export function loadCosDaily(month: string): Promise<Map<string, CosDay>> {
  const [from, to] = monthRange(month);
  return loadCosRange(from, to);
}

/** Data COS harian (file Progres) tanggal from..to. */
export async function loadCosRange(from: string, to: string): Promise<Map<string, CosDay>> {
  const [rows] = await sourcePool.query<RowDataPacket[]>(
    `SELECT tanggal, produk, spend_sales_promotion AS sp, omset_crm FROM data_cos_harian
      WHERE jenis = 'DATA' AND tanggal BETWEEN ? AND ?`,
    [from, to],
  );
  const map = new Map<string, CosDay>();
  for (const r of rows) {
    const key = `${r.tanggal}|${progresProduct(r.produk)}`;
    const d = map.get(key) ?? { salesPromotion: 0, omsetCrm: 0 };
    d.salesPromotion += Number(r.sp) || 0;
    d.omsetCrm += Number(r.omset_crm) || 0;
    map.set(key, d);
  }
  return map;
}

/** Leads CS akuisisi per hari dari sheet CS (data_crm_cs): "tanggal|NAMA CS" -> leads (form + WA + lain). */
export async function loadLeadsDaily(from: string, to: string): Promise<Map<string, number>> {
  const [rows] = await sourcePool.query<RowDataPacket[]>(
    `SELECT tanggal, cs, SUM(COALESCE(lead_form, 0) + COALESCE(lead_wa, 0) + COALESCE(lead_lain, 0)) AS leads
       FROM data_crm_cs WHERE tanggal BETWEEN ? AND ? GROUP BY tanggal, cs`,
    [from, to],
  );
  return new Map(rows.map((r) => [`${r.tanggal}|${String(r.cs).trim().toUpperCase()}`, Number(r.leads) || 0]));
}
