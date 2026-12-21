'use client';

import { useState } from 'react';
import { FileSpreadsheet } from 'lucide-react';

/**
 * Tombol "Export Excel" di bar atas: semua tabel yang sedang tampil di halaman (mengikuti filter yang aktif) diekspor ke satu file
 * .xlsx, satu tabel satu sheet. Dibuat di browser (tanpa server / library), jadi berlaku untuk semua halaman.
 * Angka "1.234", "Rp 1.234", "12,5%" jadi angka Excel; no. HP & kode tetap teks.
 */
export function ExportTables() {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="btn-export"
      title="Export data halaman ini ke Excel (sesuai filter yang aktif)"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        try {
          exportPage();
        } finally {
          setBusy(false);
        }
      }}
    >
      <FileSpreadsheet size={15} />
      <span>Export</span>
    </button>
  );
}

type Cell = { v: string | number; style: number };

/** Tautan export lengkap milik halaman (data semua halaman tabel, sesuai filter), di luar popup & template. */
function pageExportLink(root: Element): string | null {
  const a = [...root.querySelectorAll<HTMLAnchorElement>('a[href^="/api/export/"]')].find((x) => !x.closest('dialog') && !x.href.includes('template='));
  return a ? a.getAttribute('href') : null;
}

function exportPage() {
  const root = document.querySelector('.page-body');
  if (!root) return;
  // Halaman yang punya export lengkap dari server (mis. semua customer, bukan hanya 50 baris yang tampil): pakai itu.
  const full = pageExportLink(root);
  if (full) {
    window.location.href = full;
    return;
  }
  const tables = [...root.querySelectorAll('table')].filter((t) => !t.closest('dialog:not([open])') && !t.closest('.no-export') && t.offsetParent !== null);
  if (!tables.length) {
    alert('Tidak ada tabel di halaman ini untuk diekspor.');
    return;
  }
  const pageTitle = root.querySelector('h1')?.textContent?.trim() || document.title || 'Data';
  const used = new Set<string>();
  const sheets = tables.map((t, i) => ({ name: sheetName(titleOf(t) || `Tabel ${i + 1}`, used), rows: readTable(t) }));
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
  const blob = new Blob([buildXlsx(sheets) as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${slug(pageTitle)}-${today}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'data';

/** Judul tabel: judul kartu / toolbar terdekat. */
function titleOf(table: HTMLTableElement): string {
  const card = table.closest('.table-card, .card, section');
  const el = card?.querySelector('.table-toolbar strong, .card-head h3, h3, h2');
  return el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

function sheetName(raw: string, used: Set<string>): string {
  const base = raw.replace(/[\\/?*[\]:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 28) || 'Sheet';
  let name = base;
  for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base.slice(0, 26)} ${i}`;
  used.add(name.toLowerCase());
  return name;
}

/** Isi sel seperti yang tampil: nilai input / pilihan untuk tabel isian, selain itu teksnya. */
function cellText(td: HTMLTableCellElement): string {
  const field = td.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('input, textarea, select');
  if (field instanceof HTMLSelectElement) return field.selectedOptions[0]?.textContent?.trim() ?? '';
  if (field instanceof HTMLInputElement && field.type === 'checkbox') return field.checked ? '✓' : '';
  if (field) return field.value.trim();
  return (td.innerText || td.textContent || '').replace(/\s*\n\s*/g, ' · ').replace(/\s+/g, ' ').trim();
}

/** Teks angka gaya Indonesia -> angka Excel + gaya (1 = header, 2 = ribuan, 3 = persen, 4 = desimal). */
function toCell(text: string, header: boolean): Cell {
  if (header || !text) return { v: text, style: header ? 1 : 0 };
  const s = text.replace(/ /g, ' ').trim();
  if (/^\+?-?\d{9,}$/.test(s) || /^0\d/.test(s)) return { v: s, style: 0 }; // no. HP / kode: tetap teks
  const m = s.match(/^([+-])?\s*(Rp\s?)?(-?[\d.]+(?:,\d+)?)\s*(%)?$/i);
  if (!m || !/\d/.test(m[3])) return { v: s, style: 0 };
  if (/\.\d{1,2}$/.test(m[3]) && !/,/.test(m[3])) return { v: s, style: 0 }; // mis. "08.30" (jam)
  let num = Number(m[3].replace(/\./g, '').replace(',', '.'));
  if (!Number.isFinite(num)) return { v: s, style: 0 };
  if (m[1] === '-') num = -num;
  if (m[4]) return { v: num / 100, style: 3 };
  return { v: num, style: Number.isInteger(num) ? 2 : 4 };
}

function readTable(table: HTMLTableElement): Cell[][] {
  const rows: Cell[][] = [];
  for (const tr of table.querySelectorAll('tr')) {
    if (tr.classList.contains('is-blank')) continue; // baris kosong tabel isian
    const header = tr.parentElement?.tagName === 'THEAD';
    const cells: Cell[] = [];
    for (const td of tr.querySelectorAll<HTMLTableCellElement>('th, td')) {
      cells.push(toCell(cellText(td), header));
      for (let k = 1; k < td.colSpan; k++) cells.push({ v: '', style: header ? 1 : 0 });
    }
    if (cells.some((c) => c.v !== '')) rows.push(cells);
  }
  return rows;
}

// ---------- penulis .xlsx kecil (zip tanpa kompresi) ----------

const enc = new TextEncoder();
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(b: Uint8Array): number {
  let c = ~0 >>> 0;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return ~c >>> 0;
}

function zipStore(files: [string, string][]): Uint8Array {
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, text] of files) {
    const nameB = enc.encode(name);
    const data = enc.encode(text);
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true);
    local.setUint16(8, 0, true); // tanpa kompresi
    local.setUint16(12, 0x21, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, nameB.length, true);
    parts.push(new Uint8Array(local.buffer), nameB, data);
    const dir = new DataView(new ArrayBuffer(46));
    dir.setUint32(0, 0x02014b50, true);
    dir.setUint16(4, 20, true);
    dir.setUint16(6, 20, true);
    dir.setUint16(8, 0x0800, true);
    dir.setUint16(14, 0x21, true);
    dir.setUint32(16, crc, true);
    dir.setUint32(20, data.length, true);
    dir.setUint32(24, data.length, true);
    dir.setUint16(28, nameB.length, true);
    dir.setUint32(42, offset, true);
    central.push(new Uint8Array(dir.buffer), nameB);
    offset += 30 + nameB.length + data.length;
  }
  const size = central.reduce((s, b) => s + b.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((s, b) => s + b.length, 0));
  let p = 0;
  for (const b of all) {
    out.set(b, p);
    p += b.length;
  }
  return out;
}

const xml = (s: string) =>
  s
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const col = (i: number): string => (i < 26 ? String.fromCharCode(65 + i) : col(Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26)));
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

function sheetXml(rows: Cell[][]): string {
  const widths: number[] = [];
  for (const r of rows) r.forEach((c, i) => (widths[i] = Math.min(60, Math.max(widths[i] ?? 8, String(c.v).length + 2))));
  const cols = widths.length ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : '';
  const body = rows
    .map(
      (r, ri) =>
        `<row r="${ri + 1}">${r
          .map((c, ci) => {
            const ref = `${col(ci)}${ri + 1}`;
            const s = c.style ? ` s="${c.style}"` : '';
            return typeof c.v === 'number' ? `<c r="${ref}"${s}><v>${c.v}</v></c>` : `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${xml(c.v)}</t></is></c>`;
          })
          .join('')}</row>`,
    )
    .join('');
  return (
    HEAD +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
    `${cols}<sheetData>${body}</sheetData></worksheet>`
  );
}

const STYLES =
  HEAD +
  '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
  '<numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0"/><numFmt numFmtId="165" formatCode="#,##0.00"/></numFmts>' +
  '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
  '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEEF2FF"/></patternFill></fill></fills>' +
  '<borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs>' +
  '<cellXfs count="5"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="10" applyNumberFormat="1"/><xf numFmtId="165" applyNumberFormat="1"/></cellXfs>' +
  '</styleSheet>';

function buildXlsx(sheets: { name: string; rows: Cell[][] }[]): Uint8Array {
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  return zipStore([
    [
      '[Content_Types].xml',
      HEAD +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') +
        '</Types>',
    ],
    ['_rels/.rels', `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    [
      'xl/_rels/workbook.xml.rels',
      `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') +
        `<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    ],
    [
      'xl/workbook.xml',
      `${HEAD}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${REL}"><sheets>` +
        sheets.map((s, i) => `<sheet name="${xml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') +
        '</sheets></workbook>',
    ],
    ['xl/styles.xml', STYLES],
    ...sheets.map((s, i): [string, string] => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s.rows)]),
  ]);
}
