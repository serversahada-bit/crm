// Upload jadwal promo dari file Excel / CSV. Kolom dikenali dari judulnya (urutan bebas), sama dengan file Export / template.
import { JadwalPromoInput, JP_PRODUCTS, JpProduct, VALUE_CREATION } from './jadwalPromoForm';
import { parseMoney, parseSheetDate } from './promoForm';
import { excelDate } from './xlsxRead';

type Field = keyof Omit<JadwalPromoInput, 'produk' | 'valueCreation'> | 'produk' | 'valueCreation';

/** Judul kolom (huruf kecil, tanpa tanda baca) -> isian. Dicek dari atas; yang pertama cocok dipakai. */
const HEADERS: [RegExp, Field][] = [
  [/^bulan$/, 'bulan'],
  [/tanggal|mulai blast|tgl/, 'tanggal'],
  [/produk/, 'produk'],
  [/jenis|hadiah|^promo$/, 'promo'],
  [/program/, 'program'],
  [/peruntukan/, 'peruntukan'],
  [/data bulan|data$/, 'dataBulan'],
  [/keterangan/, 'keterangan'],
  [/desain|cw/, 'jadwalDesain'],
  [/jumlah bonus/, 'jumlahBonus'],
  [/sisa bonus/, 'sisaBonus'], // juga "Sisa Bonus Bulan Lalu" (template baru)
  [/alamat/, 'alamat'],
  [/box/, 'box'],
  [/value/, 'valueCreation'],
  [/evaluasi/, 'evaluasi'],
];

/** Kolom template upload (sama dengan file export, tanpa kolom hitungan / riwayat ubah). */
export const TEMPLATE_HEADERS = [
  'Tanggal Mulai Blast',
  'Produk',
  'Jenis/Hadiah Promo',
  'Program',
  'Peruntukan',
  'Data Bulan',
  'Keterangan',
  'Jadwal Order Desain & CW',
  'Jumlah Bonus',
  'Sisa Bonus Bulan Lalu',
  'Value Creation',
] as const;

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

/** "Gamamilk Premium", "GMP", "premium" -> GMP; "Semua" / "All" -> semua produk Gamamilk. Bisa beberapa dipisah koma / "&". */
export function parseProducts(raw: string): JpProduct[] {
  const out = new Set<JpProduct>();
  for (const part of raw.split(/[,;/&+]|\bdan\b/i)) {
    const s = norm(part);
    if (!s) continue;
    if (/^(semua|all)/.test(s)) ['GM', 'GMP', 'GMPLUS', 'SEREAL'].forEach((c) => out.add(c as JpProduct));
    else if (/premium|^gmp$/.test(s)) out.add('GMP');
    else if (/plus/.test(s)) out.add('GMPLUS');
    else if (/sereal|cereal/.test(s)) out.add('SEREAL');
    else if (/nait/.test(s)) out.add('GNAIT');
    else if (/pheno/.test(s)) out.add('PHENO');
    else if (/gamamilk|reguler|^gm$/.test(s)) out.add('GM');
    else {
      const exact = JP_PRODUCTS.find((p) => norm(p.code) === s || norm(p.label) === s);
      if (exact) out.add(exact.code);
    }
  }
  return [...out];
}

function parseTanggal(raw: string, fallbackMonth: string): { tanggal: string; allDay: boolean } | null {
  const s = raw.trim();
  if (!s || /all ?day|sebulan|full/i.test(s)) return { tanggal: '', allDay: true };
  const iso = excelDate(s) ?? parseSheetDate(s, fallbackMonth || undefined) ?? parseSheetDate(s.slice(0, 10));
  return iso ? { tanggal: iso, allDay: false } : null;
}

export interface PromoImport {
  rows: JadwalPromoInput[];
  months: string[]; // bulan yang ada di file (akan diganti isinya)
  skipped: string[]; // alasan baris dilewati
}

/**
 * Baris file -> promo. Baris judul dicari otomatis (baris pertama yang punya kolom tanggal & promo).
 * `defaultMonth` dipakai untuk promo "All day" tanpa kolom Bulan, dan tanggal yang hanya berisi angka hari.
 */
export function parseJadwalPromoRows(table: string[][], defaultMonth: string): PromoImport {
  const headerAt = table.findIndex((r) => {
    const cells = r.map(norm);
    return cells.some((c) => /tanggal|mulai blast/.test(c)) && cells.some((c) => /jenis|hadiah|promo/.test(c));
  });
  if (headerAt < 0) return { rows: [], months: [], skipped: ['Baris judul tidak ditemukan. Pakai template: harus ada kolom "Tanggal Mulai Blast" dan "Jenis/Hadiah Promo".'] };

  const col = new Map<Field, number>();
  table[headerAt].forEach((h, i) => {
    const s = norm(h);
    const field = HEADERS.find(([re]) => re.test(s))?.[1];
    if (field && !col.has(field)) col.set(field, i);
  });
  const get = (r: string[], f: Field) => (col.has(f) ? (r[col.get(f)!] ?? '').trim() : '');
  const num = (r: string[], f: Field) => (get(r, f) ? Math.min(parseMoney(get(r, f)), 10_000_000) : null);

  const rows: JadwalPromoInput[] = [];
  const skipped: string[] = [];
  table.slice(headerAt + 1).forEach((r, i) => {
    const line = headerAt + i + 2; // nomor baris di Excel
    const promo = get(r, 'promo').slice(0, 300);
    if (!promo && !get(r, 'tanggal')) return; // baris kosong
    if (!promo) return void skipped.push(`Baris ${line}: jenis/hadiah promo kosong.`);
    const when = parseTanggal(get(r, 'tanggal'), get(r, 'bulan') || defaultMonth);
    if (!when) return void skipped.push(`Baris ${line}: tanggal "${get(r, 'tanggal')}" tidak terbaca.`);
    const bulanCell = get(r, 'bulan');
    const bulan = when.tanggal ? when.tanggal.slice(0, 7) : /^\d{4}-\d{2}$/.test(bulanCell) ? bulanCell : defaultMonth;
    const produk = parseProducts(get(r, 'produk'));
    if (!produk.length) return void skipped.push(`Baris ${line}: produk "${get(r, 'produk')}" tidak dikenal.`);
    const valueCreation = VALUE_CREATION.filter((v) => norm(get(r, 'valueCreation')).includes(norm(v).split(' ')[0]));
    for (const p of produk) {
      rows.push({
        bulan,
        tanggal: when.tanggal,
        produk: p,
        promo,
        program: get(r, 'program').slice(0, 200),
        peruntukan: get(r, 'peruntukan').slice(0, 300),
        dataBulan: get(r, 'dataBulan').slice(0, 100),
        keterangan: get(r, 'keterangan').slice(0, 500),
        jadwalDesain: (excelDate(get(r, 'jadwalDesain')) ?? get(r, 'jadwalDesain')).slice(0, 200),
        jumlahBonus: num(r, 'jumlahBonus'),
        sisaBonus: num(r, 'sisaBonus'),
        alamat: num(r, 'alamat') ?? 0,
        box: num(r, 'box') ?? 0,
        valueCreation,
        evaluasi: get(r, 'evaluasi').slice(0, 500),
      });
    }
  });
  return { rows, months: [...new Set(rows.map((r) => r.bulan))].sort(), skipped };
}
