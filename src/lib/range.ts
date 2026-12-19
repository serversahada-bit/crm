// Filter rentang tanggal "dari - sampai" yang dipakai bersama semua halaman (?dari=YYYY-MM-DD&sampai=YYYY-MM-DD).
// Aman dipakai di browser maupun server.
import type { SearchParams } from './params';

export interface DateRange {
  dari: string;
  sampai: string;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
export const monthStart = (date: string) => `${date.slice(0, 7)}-01`;
export const monthEnd = (date: string) => {
  const [y, m] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};

const valid = (v: unknown): v is string => typeof v === 'string' && DATE_RE.test(v) && !Number.isNaN(Date.parse(v));

/**
 * Rentang dari ?dari & ?sampai. Bila tidak diisi tapi ada ?bulan=YYYY-MM (tautan lama), dipakai bulan itu.
 * Tanpa keduanya: `fallback` (biasanya bulan berjalan). Dari > sampai ditukar.
 */
export function readRange(sp: SearchParams, fallback: DateRange): DateRange {
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k]![0] : sp[k]);
  let dari = one('dari');
  let sampai = one('sampai');
  const bulan = one('bulan');
  if (!valid(dari) && !valid(sampai) && typeof bulan === 'string' && /^\d{4}-\d{2}$/.test(bulan)) {
    dari = `${bulan}-01`;
    sampai = monthEnd(dari);
  }
  const d = valid(dari) ? dari : valid(sampai) ? monthStart(sampai) : fallback.dari;
  const s = valid(sampai) ? sampai : valid(dari) ? monthEnd(dari) : fallback.sampai;
  return d <= s ? { dari: d, sampai: s } : { dari: s, sampai: d };
}

/** Bulan berjalan s.d. akhir bulan. */
export const thisMonth = (today: string): DateRange => ({ dari: monthStart(today), sampai: monthEnd(today) });

/** Pilihan cepat rentang. */
export function rangePresets(today: string): { label: string; dari: string; sampai: string }[] {
  const lastMonthEnd = addDays(monthStart(today), -1);
  const dow = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
  const monday = addDays(today, -dow);
  return [
    { label: 'Hari ini', dari: today, sampai: today },
    { label: 'Kemarin', dari: addDays(today, -1), sampai: addDays(today, -1) },
    { label: 'Minggu ini', dari: monday, sampai: addDays(monday, 6) },
    { label: '7 hari', dari: addDays(today, -6), sampai: today },
    { label: '30 hari', dari: addDays(today, -29), sampai: today },
    { label: 'Bulan ini', dari: monthStart(today), sampai: monthEnd(today) },
    { label: 'Bulan lalu', dari: monthStart(lastMonthEnd), sampai: lastMonthEnd },
    { label: 'Tahun ini', dari: `${today.slice(0, 4)}-01-01`, sampai: `${today.slice(0, 4)}-12-31` },
  ];
}

/** Bulan-bulan ("YYYY-MM") yang tersentuh rentang, urut. */
export function monthsIn(r: DateRange): string[] {
  const out: string[] = [];
  let m = r.dari.slice(0, 7);
  const last = r.sampai.slice(0, 7);
  while (m <= last && out.length < 240) {
    out.push(m);
    const [y, mm] = m.split('-').map(Number);
    m = new Date(Date.UTC(y, mm, 1)).toISOString().slice(0, 7);
  }
  return out;
}

export const inRange = (date: string, r: DateRange) => date >= r.dari && date <= r.sampai;

/** Query string rentang untuk tautan / export, mis. "dari=2026-12-01&sampai=2026-12-31". */
export const rangeQuery = (r: DateRange) => `dari=${r.dari}&sampai=${r.sampai}`;
