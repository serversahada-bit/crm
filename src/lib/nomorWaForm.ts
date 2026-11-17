// Status harian nomor WA CRM (dulu di Google Sheet "Update Nomor CRM"): tiap hari setiap nomor dicatat statusnya.
// Konstanta & perhitungan di sini aman dipakai di browser; akses database ada di nomorWa.ts.
import { DATE_RE, splitSheetLine } from './promoForm';
import { normalizePhone } from './responForm';

export const NOMOR_STATUSES = ['Aktif', 'Dibatasi', 'Terblokir', 'Permanen', 'Resting'] as const;
export type NomorStatus = (typeof NOMOR_STATUSES)[number];

export const STATUS_TONE: Record<NomorStatus, string> = { Aktif: 'success', Dibatasi: 'warning', Terblokir: 'danger', Permanen: 'danger', Resting: 'info' };

/** Saran isian "Metode" & "Jenis Data" sesuai daftar pilihan di sheet; boleh diketik bebas. */
export const METODE_SUGGESTIONS = ['Client pro', 'Mekari', 'Watzap', 'Manual'] as const;
export const JENIS_DATA_SUGGESTIONS = ['RO 1 up aktif', 'RO 1 up bulan 2', 'RO 1 up bulan 3', 'RO 1 up > 3 bulan', 'New Customer'] as const;

/** Produk sesuai daftar di sheet (GM, GMP, EC, PB, G'Nait) ditambah GM Plus. */
export const NOMOR_PRODUCTS = [
  { code: 'GM', label: 'GM' },
  { code: 'GMP', label: 'GMP' },
  { code: 'GMPLUS', label: 'GM Plus' },
  { code: 'EC', label: 'EC (Etacefit)' },
  { code: 'PHENO', label: 'PB (Pheno Body)' },
  { code: 'GNAIT', label: "G'Nait" },
] as const;
export type NomorProduct = (typeof NOMOR_PRODUCTS)[number]['code'];

export function isNomorProduct(code: string): code is NomorProduct {
  return NOMOR_PRODUCTS.some((p) => p.code === code);
}

export interface NomorRecord {
  id: number;
  tanggal: string;
  nomor: string;
  cs: string; // CS pemegang nomor
  status: NomorStatus;
  metode: string;
  jenisData: string;
  produk: NomorProduct;
  jumlah: string; // jumlah data yang di-blast / keterangan jumlah, mis. "100 nomor"
  catatan: string;
  by: string; // terakhir diubah oleh
  at: string; // "YYYY-MM-DD HH:MM:SS"
}

/** Satu baris isian (tanpa id & jejak ubah). */
export type NomorInput = Pick<NomorRecord, 'tanggal' | 'nomor' | 'cs' | 'status' | 'metode' | 'jenisData' | 'produk' | 'jumlah' | 'catatan'>;

export function isNomorStatus(value: string): value is NomorStatus {
  return (NOMOR_STATUSES as readonly string[]).includes(value);
}

export function nomorProductLabel(code: string): string {
  return NOMOR_PRODUCTS.find((p) => p.code === code)?.label ?? code;
}

/** Jumlah hari per status. */
export function countStatus(list: { status: NomorStatus }[]): Record<NomorStatus, number> {
  const count = Object.fromEntries(NOMOR_STATUSES.map((s) => [s, 0])) as Record<NomorStatus, number>;
  for (const r of list) count[r.status] += 1;
  return count;
}

const ID_MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7, agu: 8, ags: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12,
};

/** "01 Okt" / "1 Oktober" (tahun dari `year`), "2026-10-01", atau "1/10/2026" -> "2026-10-01". Selain itu null. */
export function parseIdDate(raw: string, year: number): string | null {
  const s = raw.trim().toLowerCase();
  let iso: string | null = null;
  if (DATE_RE.test(s)) iso = s;
  const dm = s.match(/^(\d{1,2})\s+([a-z]{3})[a-z]*\.?$/);
  if (dm && ID_MONTHS[dm[2]]) iso = `${year}-${String(ID_MONTHS[dm[2]]).padStart(2, '0')}-${dm[1].padStart(2, '0')}`;
  const dmy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dmy) iso = `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  if (!iso) return null;
  const d = new Date(iso);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(iso) ? iso : null;
}

/** "GM", "GMP", "GM Plus", "PB", "G'Nait" dari sheet -> kode produk. */
export function parseProduct(raw: string): NomorProduct | null {
  const s = raw.toUpperCase().replace(/[^A-Z]/g, '');
  const map: Record<string, NomorProduct> = {
    GM: 'GM', GAMAMILK: 'GM', GMP: 'GMP', GAMAMILKPREMIUM: 'GMP', GMPLUS: 'GMPLUS', GAMAMILKPLUS: 'GMPLUS',
    EC: 'EC', ETACEFIT: 'EC', PB: 'PHENO', PHENO: 'PHENO', PHENOBODY: 'PHENO', GNAIT: 'GNAIT',
  };
  return map[s] ?? null;
}

const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

/**
 * Baris tempelan dari tab satu CS: Tanggal | Nomor | Status | Metode | Jenis Data | Produk | Jumlah.
 * Tanggal kosong = sama dengan baris di atasnya. Bulan Jan..Des dibaca dengan tahun `year`.
 */
export function parseNomorSheet(text: string, year: number, cs: string): { rows: NomorInput[]; skipped: number } {
  const rows: NomorInput[] = [];
  let skipped = 0;
  let tanggal: string | null = null;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const cells = splitSheetLine(line).map((c) => c.trim());
    if (cells[0]) tanggal = parseIdDate(cells[0], year) ?? (/tanggal/i.test(cells[0]) ? tanggal : null);
    const nomor = normalizePhone(cells[1] ?? '');
    const status = titleCase(cells[2] ?? '');
    const produk = parseProduct(cells[5] ?? '') ?? 'GM';
    if (!tanggal || nomor.length < 9 || !isNomorStatus(status)) {
      if (!/tanggal|nomor/i.test(line)) skipped += 1; // baris judul tidak dihitung
      continue;
    }
    rows.push({
      tanggal,
      nomor,
      cs,
      status,
      metode: (cells[3] ?? '').slice(0, 50),
      jenisData: (cells[4] ?? '').slice(0, 100),
      produk,
      jumlah: (cells[6] ?? '').slice(0, 100),
      catatan: '',
    });
  }
  return { rows, skipped };
}
