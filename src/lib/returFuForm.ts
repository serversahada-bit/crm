// Status follow-up CS untuk order retur. Aman dipakai di browser; akses database ada di returFu.ts.

export const FU_STATUSES = [
  { value: 'dihubungi', label: 'Sudah dihubungi', tone: 'info' },
  { value: 'kirim_ulang', label: 'Kirim ulang (resend)', tone: 'success' },
  { value: 'tidak_bisa', label: 'Tidak bisa dihubungi', tone: 'warning' },
  { value: 'batal', label: 'Tidak jadi / batal', tone: 'danger' },
] as const;

export type FuStatus = (typeof FU_STATUSES)[number]['value'];

export interface FuRecord {
  status: FuStatus;
  catatan: string;
  by: string;
  at: string; // "YYYY-MM-DD HH:MM:SS" WIB
}

export function isFuStatus(v: string): v is FuStatus {
  return FU_STATUSES.some((s) => s.value === v);
}

export function fuInfo(v: FuStatus) {
  return FU_STATUSES.find((s) => s.value === v)!;
}
