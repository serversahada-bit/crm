// Matriks KPI bulanan per divisi (dulu di Google Sheet "MATRIKS <BULAN> <TAHUN>", satu tab per divisi).
// Kolom: MATRIKS (poin penilaian), NORM (target), RESULT (hasil), ARGUMENT (penjelasan), KOREKSI (saran perbaikan).
import { splitSheetLine } from './promoForm';

export const DIVISI = [
  { code: 'CSCRM', label: 'CS CRM' },
  { code: 'MARKOM', label: 'Marketing Communication' },
  { code: 'META', label: 'Akuisisi - Meta' },
  { code: 'GOOGLE', label: 'Akuisisi - Google' },
  { code: 'ECOMMERCE', label: 'E-Commerce' },
  { code: 'TIKTOK', label: 'TikTok' },
] as const;
export type Divisi = (typeof DIVISI)[number]['code'];

export interface MatriksRecord {
  id: number;
  bulan: string; // "YYYY-MM"
  divisi: Divisi;
  urutan: number;
  matriks: string;
  norm: string;
  result: string;
  argument: string;
  koreksi: string;
  by: string;
  at: string;
}

export type MatriksInput = Omit<MatriksRecord, 'id' | 'by' | 'at'>;

export function isDivisi(code: string): code is Divisi {
  return DIVISI.some((d) => d.code === code);
}

export function divisiLabel(code: string): string {
  return DIVISI.find((d) => d.code === code)?.label ?? code;
}

/** Baris tempelan dari tab divisi: NO | MATRIKS | NORM | RESULT | ARGUMENT | KOREKSI. Baris tanpa nama matriks dilewati. */
export function parseMatriksSheet(text: string, bulan: string, divisi: Divisi): MatriksInput[] {
  const rows: MatriksInput[] = [];
  for (const line of text.split(/\r?\n/)) {
    const c = splitSheetLine(line).map((x) => x.replace(/\s+/g, ' ').trim());
    const matriks = c[1] ?? '';
    if (!matriks || /^matriks$/i.test(matriks)) continue;
    rows.push({
      bulan,
      divisi,
      urutan: rows.length + 1,
      matriks: matriks.slice(0, 300),
      norm: (c[2] ?? '').slice(0, 200),
      result: (c[3] ?? '').slice(0, 200),
      argument: (c[4] ?? '').slice(0, 1000),
      koreksi: (c[5] ?? '').slice(0, 1000),
    });
  }
  return rows;
}
