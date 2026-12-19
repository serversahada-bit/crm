// Daily activity tim CS/CRM (dulu di Google Sheet "CS CRM ... Daily Activity", satu tab per hari).
// Konstanta & perhitungan di sini aman dipakai di browser; akses database ada di aktivitas.ts.
import { TIME_RE } from './blastingForm';
import { splitSheetLine } from './promoForm';

export const AKTIVITAS_STATUSES = ['Done', 'Daily', 'In-progress', 'Follow up', 'Hold'] as const;
export type AktivitasStatus = (typeof AKTIVITAS_STATUSES)[number];

export const AKTIVITAS_TONE: Record<AktivitasStatus, string> = {
  Done: 'success',
  Daily: 'info',
  'In-progress': 'warning',
  'Follow up': 'warning',
  Hold: 'danger',
};

/** Saran isian "Posisi" sesuai sheet; boleh diketik bebas. */
export const POSISI_SUGGESTIONS = ['SPV', 'KOOR CRM', 'LEADER CRM', 'SALES CRM', 'CRM', 'CS CRM', 'KOOR CS', 'SALES CS', 'ADMIN'] as const;

export interface AktivitasRecord {
  id: number;
  tanggal: string;
  nama: string;
  posisi: string;
  aktivitas: string;
  status: AktivitasStatus;
  mulai: string; // "HH:MM" atau ''
  selesai: string; // "HH:MM" atau ''
  remarks: string; // link hasil pekerjaan / catatan
  feedback: string;
  by: string; // terakhir diubah oleh
  at: string; // "YYYY-MM-DD HH:MM:SS"
}

export type AktivitasInput = Omit<AktivitasRecord, 'id' | 'by' | 'at'>;

export function isAktivitasStatus(value: string): value is AktivitasStatus {
  return (AKTIVITAS_STATUSES as readonly string[]).includes(value);
}

/** "done", "in progress", "follow-up", "On hold" dari sheet -> status baku, atau null. */
export function parseStatus(raw: string): AktivitasStatus | null {
  const s = raw.toLowerCase().replace(/[^a-z]/g, '');
  const map: Record<string, AktivitasStatus> = {
    done: 'Done',
    selesai: 'Done',
    daily: 'Daily',
    inprogress: 'In-progress',
    progress: 'In-progress',
    onprogress: 'In-progress',
    followup: 'Follow up',
    fu: 'Follow up',
    hold: 'Hold',
    onhold: 'Hold',
  };
  return map[s] ?? null;
}

/** "08.00", "8:00", "08.30", "0830", "8" -> "08:00" / "08:30"; selain itu ''. */
export function parseTime(raw: string): string {
  const v = raw.trim();
  const m = v.match(/^(\d{1,2})[.:,](\d{2})$/) ?? v.match(/^(\d{1,2})(\d{2})$/) ?? v.match(/^(\d{1,2})()$/);
  if (!m) return '';
  const t = `${m[1].padStart(2, '0')}:${m[2] || '00'}`;
  return TIME_RE.test(t) ? t : '';
}

/** "08:00" -> "08.00" seperti penulisan di sheet. */
export const dotTime = (t: string) => t.replace(':', '.');

/** Pecah teks menjadi potongan biasa & link (http/https), untuk menampilkan remarks. */
export function splitLinks(text: string): { text: string; href?: string }[] {
  return text
    .split(/(https?:\/\/[^\s]+)/g)
    .filter(Boolean)
    .map((part) => (/^https?:\/\//.test(part) ? { text: part, href: part } : { text: part }));
}

/**
 * Baris tempelan dari sheet, kolom NAME | POSISI | ACTIVITIES | STATUS | START | FINISH | REMARKS | FEEDBACK.
 * Nama & posisi kosong = sama dengan baris di atasnya (sel digabung). Baris tanpa aktivitas atau status dilewati.
 */
export function parseAktivitasSheet(text: string, tanggal: string): { rows: AktivitasInput[]; skipped: number } {
  const rows: AktivitasInput[] = [];
  let skipped = 0;
  let nama = '';
  let posisi = '';
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const c = splitSheetLine(line).map((x) => x.trim());
    if (/^(name|nama)$/i.test(c[0] ?? '') || /^activities$/i.test(c[2] ?? '') || /^start$/i.test(c[4] ?? '')) continue; // baris judul
    const filled = c.filter(Boolean);
    if (filled.length > 1 && filled.every((x) => x === filled[0])) continue; // baris judul bagian (sel digabung), mis. "CS CRM HERBIYON"
    if (c[0]) {
      nama = c[0].toUpperCase().slice(0, 100);
      posisi = (c[1] || posisi).toUpperCase().slice(0, 50);
    } else if (c[1]) posisi = c[1].toUpperCase().slice(0, 50);
    const aktivitas = (c[2] ?? '').replace(/\s+/g, ' ').slice(0, 500);
    if (!aktivitas) continue;
    const status = parseStatus(c[3] ?? '');
    if (!nama || !status) {
      skipped += 1;
      continue;
    }
    rows.push({
      tanggal,
      nama,
      posisi,
      aktivitas,
      status,
      mulai: parseTime(c[4] ?? ''),
      selesai: parseTime(c[5] ?? ''),
      remarks: (c[6] ?? '').slice(0, 1000),
      feedback: (c[7] ?? '').slice(0, 500),
    });
  }
  return { rows, skipped };
}
