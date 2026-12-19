// Konversi isian sel tabel spreadsheet (SheetGrid) <-> data asli. Aman dipakai di browser maupun server.
import { dotTime, parseTime } from './aktivitasForm';
import { parseSheetDate } from './promoForm';

/** "2026-12-05" -> "05/12/2026" seperti penulisan di sheet. */
export const dateCell = (iso: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');

/** Isian sel tanggal -> "YYYY-MM-DD"; '' bila kosong, null bila tidak terbaca. "5" / "5 Des" memakai bulan `month`. */
export function readDateCell(text: string, month?: string): string | null {
  const s = text.trim();
  if (!s) return '';
  return parseSheetDate(s, month) ?? parseSheetDate(s.slice(0, 10));
}

/** Tanggal tempelan dirapikan jadi "dd/mm/yyyy" bila terbaca. */
export const pasteDate = (month?: string) => (raw: string) => {
  const iso = readDateCell(raw, month);
  return iso ? dateCell(iso) : raw;
};

/** "08:00" -> "08.00". */
export const timeCell = (t: string) => (t ? dotTime(t) : '');

/** Isian sel jam (08.00, 8:00, 0800, 8) -> "HH:MM"; '' bila kosong, null bila tidak terbaca. */
export function readTimeCell(text: string): string | null {
  const s = text.trim();
  if (!s) return '';
  return parseTime(s) || null;
}

/** Isian baris -> FormData, supaya server action bisa memakai pembaca form yang sudah ada. */
export function toFormData(values: Record<string, string | string[]>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) {
    if (Array.isArray(v)) v.forEach((x) => fd.append(k, x));
    else fd.set(k, v);
  }
  return fd;
}
