// Pembaca file Excel (.xlsx) / CSV sederhana untuk fitur upload, tanpa library tambahan.
// .xlsx = arsip zip berisi XML: sel diambil dari sheet pertama (atau sheet bernama `sheetName`), teks dari sharedStrings.
import { inflateRawSync } from 'zlib';
import { splitSheetLine } from './promoForm';

/** Isi file zip: nama file -> isi (sudah didekompres). */
function unzip(buf: Buffer): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  // Cari End Of Central Directory dari belakang file.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Bukan file .xlsx yang valid.');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    const dataStart = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(dataStart, dataStart + size);
    if (method === 0) files.set(name, raw);
    else if (method === 8) files.set(name, inflateRawSync(raw));
    p += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

const decode = (s: string) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&amp;/g, '&');

/** Teks dari elemen <si> / <is>: gabungan semua <t> (termasuk teks berformat <r><t>). */
const textOf = (xml: string) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => decode(m[1])).join('');

/** "AB12" -> indeks kolom 27. */
function colIndex(ref: string): number {
  let n = 0;
  for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** Baris-baris sheet sebagai teks. Angka tetap teks angka (tanggal Excel = nomor seri, lihat excelDate). */
export function readXlsxRows(buf: Buffer, sheetName?: string): string[][] {
  const files = unzip(buf);
  const shared = [...(files.get('xl/sharedStrings.xml')?.toString('utf8') ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]));

  // Sheet yang dipakai: nama yang diminta, atau sheet pertama di workbook.
  const workbook = files.get('xl/workbook.xml')?.toString('utf8') ?? '';
  const rels = files.get('xl/_rels/workbook.xml.rels')?.toString('utf8') ?? '';
  // Urutan atribut berbeda-beda antar aplikasi (Excel, Google Sheet, openpyxl), jadi dibaca per atribut.
  const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1] ?? '';
  const sheets = [...workbook.matchAll(/<sheet\b[^>]*>/g)].map((m) => ({ name: decode(attr(m[0], 'name')), rid: attr(m[0], 'r:id') }));
  const chosen = sheets.find((s) => sheetName && s.name.trim().toLowerCase() === sheetName.toLowerCase()) ?? sheets[0];
  const target = chosen && [...rels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => m[0]).find((t) => attr(t, 'Id') === chosen.rid);
  const targetPath = target ? attr(target, 'Target') : '';
  const path = targetPath ? `xl/${targetPath.replace(/^\/?xl\//, '')}` : 'xl/worksheets/sheet1.xml';
  const xml = files.get(path)?.toString('utf8');
  if (!xml) throw new Error('Sheet tidak ditemukan di file.');

  const rows: string[][] = [];
  for (const row of xml.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)) {
    const cells: string[] = [];
    for (const c of row[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1];
      const body = c[2] ?? '';
      const ref = attrs.match(/r="([A-Z]+\d+)"/)?.[1];
      const type = attrs.match(/t="([^"]+)"/)?.[1];
      const v = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      let value = '';
      if (type === 's') value = shared[Number(v)] ?? '';
      else if (type === 'inlineStr') value = textOf(body);
      else if (v !== undefined) value = decode(v);
      cells[ref ? colIndex(ref) : cells.length] = value;
    }
    // Baris kosong tidak ditulis di file; posisinya dari atribut r agar nomor baris sama dengan di Excel.
    const at = Number(row[1].match(/\br="(\d+)"/)?.[1] ?? rows.length + 1) - 1;
    rows[at] = Array.from(cells, (x) => x ?? '');
  }
  return Array.from(rows, (r) => r ?? []);
}

/** Baris dari file upload: .xlsx atau .csv / teks (dipisah koma atau tab). */
export async function readUploadRows(file: File, sheetName?: string): Promise<string[][]> {
  const buf = Buffer.from(await file.arrayBuffer());
  if (buf.subarray(0, 2).toString() === 'PK') return readXlsxRows(buf, sheetName);
  return buf
    .toString('utf8')
    .replace(/^﻿/, '')
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .map((line) => splitSheetLine(line).map((c) => c.trim().replace(/^"|"$/g, '')));
}

/** Nomor seri tanggal Excel (mis. "46357") -> "YYYY-MM-DD"; selain itu null. */
export function excelDate(raw: string): string | null {
  if (!/^\d{5}(\.\d+)?$/.test(raw.trim())) return null;
  const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(raw)) * 86_400_000);
  return d.toISOString().slice(0, 10);
}
