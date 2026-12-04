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

/**
 * Isi file HC (Excel / CSV) -> teks tempelan 6 kolom NO | MATRIKS | NORM | RESULT | ARGUMENT | KOREKSI.
 * Kolom dikenali dari baris judul (MATRIKS / KPI / INDIKATOR, NORM / TARGET, RESULT / REALISASI / HASIL, ...);
 * tanpa baris judul, urutan kolom dianggap sama dengan sheet lama.
 */
export function matriksTextFromRows(table: string[][]): string {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z ]+/g, ' ').trim();
  // Baris judul kolom = ada kolom nama matriks DAN kolom norm/target atau result (bukan judul besar di atas tabel).
  const headerAt = table.findIndex(
    (r) => r.some((c) => /^(matriks|kpi|indikator)/.test(norm(c))) && r.some((c) => /^(norm|target|standar|result|realisasi|hasil|capaian)/.test(norm(c))),
  );
  if (headerAt < 0) return table.map((r) => r.join('\t')).join('\n');
  const head = table[headerAt].map(norm);
  const find = (re: RegExp) => head.findIndex((h) => re.test(h));
  const cols = [find(/^no/), find(/^(matriks|kpi|indikator)/), find(/norm|target|standar/), find(/result|realisasi|hasil|capaian/), find(/argument|alasan|analisa/), find(/koreksi|catatan|evaluasi/)];
  return table
    .slice(headerAt + 1)
    .map((r) => cols.map((i) => (i >= 0 ? (r[i] ?? '').replace(/[\t\r\n]+/g, ' ') : '')).join('\t'))
    .join('\n');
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
