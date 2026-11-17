// Data pertumbuhan tim CRM (dulu di Google Sheet "DATA PERTUMBUHAN TIM CRM", satu tab per CS, satu baris per bulan).
// Konstanta & perhitungan di sini aman dipakai di browser; akses database ada di pertumbuhan.ts.
import { parseNumber } from './performaBlastForm';
import { splitSheetLine } from './promoForm';

export const BULAN_NAMES = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

export interface PertumbuhanRecord {
  id: number;
  tahun: number;
  bulan: number; // 1-12
  cs: string;
  targetAlamat: number | null;
  targetBox: number | null;
  capaianAlamat: number | null;
  capaianBox: number | null;
  crRo0: number | null; // persen, mis. 33.58
  crRo1: number | null; // persen
  upselling: number | null; // box per alamat
  catatan: string;
  by: string;
  at: string;
}

export type PertumbuhanInput = Omit<PertumbuhanRecord, 'id' | 'by' | 'at'>;

/** % capaian = capaian box ÷ target box (sama dengan rumus di sheet). */
export function pctCapaian(r: { targetBox: number | null; capaianBox: number | null }): number | null {
  return r.targetBox && r.capaianBox !== null ? r.capaianBox / r.targetBox : null;
}

/** % pertumbuhan = capaian box bulan ini dibanding bulan sebelumnya. */
export function pctPertumbuhan(now: { capaianBox: number | null }, prev: { capaianBox: number | null } | undefined): number | null {
  return prev?.capaianBox && now.capaianBox !== null ? now.capaianBox / prev.capaianBox - 1 : null;
}

export function bulanLabel(bulan: number): string {
  return BULAN_NAMES[bulan - 1] ?? String(bulan);
}

/** "Januari", "jan", "Feb" -> 1..12; selain itu null. */
export function parseBulan(raw: string): number | null {
  const s = raw.trim().toLowerCase().slice(0, 3);
  const i = BULAN_NAMES.findIndex((b) => b.toLowerCase().startsWith(s) || (s === 'agt' && b === 'Agustus'));
  return s.length === 3 && i >= 0 ? i + 1 : null;
}

const intOrNull = (raw: string) => {
  const n = parseNumber(raw);
  return n === null ? null : Math.round(n);
};
const dec2 = (raw: string) => {
  const n = parseNumber(raw);
  return n === null ? null : Math.round(n * 100) / 100;
};

/**
 * Baris tempelan dari tab satu CS: Bulan | Target Alamat | Target Box | Capaian Alamat | Capaian Box | %Capaian | %Pertumbuhan |
 * CR RO 0 | CR RO 1 | Up Selling. Kolom % dihitung ulang. Baris tanpa nama bulan (judul, sub-baris produk, Total) dilewati.
 */
export function parsePertumbuhanSheet(text: string, cs: string, tahun: number): PertumbuhanInput[] {
  const rows: PertumbuhanInput[] = [];
  for (const line of text.split(/\r?\n/)) {
    const c = splitSheetLine(line).map((x) => x.trim());
    const bulan = parseBulan(c[0] ?? '');
    if (!bulan) continue;
    const row: PertumbuhanInput = {
      tahun,
      bulan,
      cs,
      targetAlamat: intOrNull(c[1] ?? ''),
      targetBox: intOrNull(c[2] ?? ''),
      capaianAlamat: intOrNull(c[3] ?? ''),
      capaianBox: intOrNull(c[4] ?? ''),
      crRo0: dec2(c[7] ?? ''),
      crRo1: dec2(c[8] ?? ''),
      upselling: dec2(c[9] ?? ''),
      catatan: '',
    };
    const filled = [row.targetAlamat, row.targetBox, row.capaianAlamat, row.capaianBox, row.crRo0, row.crRo1, row.upselling].some((v) => v !== null);
    if (filled) rows.push(row);
  }
  return rows;
}
