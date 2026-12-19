// Penulis file Word (.docx) sederhana tanpa library tambahan: judul, heading, paragraf, poin, dan tabel.
// Dipakai menu Data Final (laporan mingguan / bulanan untuk CEO). Pratinjau di halaman memakai blok yang sama.
import { buildZip } from './xlsx';

export type DocAlign = 'left' | 'right' | 'center';

export type DocBlock =
  | { kind: 'title'; text: string }
  | { kind: 'subtitle'; text: string }
  | { kind: 'heading'; text: string }
  | { kind: 'para'; text: string; bold?: boolean; italic?: boolean; muted?: boolean }
  | { kind: 'bullets'; items: string[] }
  | { kind: 'table'; header: string[]; rows: string[][]; align?: DocAlign[]; widths?: number[]; total?: boolean };

const esc = (s: string) =>
  s
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const PRIMARY = '3730A3'; // indigo tua
const HEADER_FILL = 'EEF2FF';
const MUTED = '64748B';

/** Teks (boleh berisi baris baru) jadi run Word. */
function runs(text: string, opts: { bold?: boolean; italic?: boolean; color?: string; size?: number } = {}): string {
  const rPr =
    (opts.bold ? '<w:b/>' : '') +
    (opts.italic ? '<w:i/>' : '') +
    (opts.color ? `<w:color w:val="${opts.color}"/>` : '') +
    (opts.size ? `<w:sz w:val="${opts.size}"/><w:szCs w:val="${opts.size}"/>` : '');
  return text
    .split('\n')
    .map((line, i) => `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}${i ? '<w:br/>' : ''}<w:t xml:space="preserve">${esc(line)}</w:t></w:r>`)
    .join('');
}

function para(inner: string, pPr = ''): string {
  return `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${inner}</w:p>`;
}

function table(b: Extract<DocBlock, { kind: 'table' }>): string {
  const cols = b.header.length;
  const widths = b.widths ?? Array.from({ length: cols }, () => 100 / cols);
  const totalTw = 9638; // lebar isi A4 dengan margin 2 cm (twip)
  const grid = widths.map((w) => `<w:gridCol w:w="${Math.round((w / 100) * totalTw)}"/>`).join('');
  const border = (side: string) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>`;
  const tblPr =
    '<w:tblPr><w:tblW w:w="5000" w:type="pct"/>' +
    `<w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(border).join('')}</w:tblBorders>` +
    '<w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="40" w:type="dxa"/><w:left w:w="90" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/><w:right w:w="90" w:type="dxa"/></w:tblCellMar></w:tblPr>';
  const cell = (text: string, i: number, kind: 'head' | 'body' | 'total') => {
    const align = kind === 'head' ? (b.align?.[i] === 'right' ? 'right' : 'left') : (b.align?.[i] ?? 'left');
    const tcPr =
      `<w:tcPr><w:tcW w:w="${Math.round((widths[i] / 100) * totalTw)}" w:type="dxa"/>` +
      (kind !== 'body' ? `<w:shd w:val="clear" w:color="auto" w:fill="${HEADER_FILL}"/>` : '') +
      '<w:vAlign w:val="center"/></w:tcPr>';
    const pPr = `<w:spacing w:before="0" w:after="0"/><w:jc w:val="${align === 'left' ? 'left' : align}"/>`;
    return `<w:tc>${tcPr}${para(runs(text, { bold: kind !== 'body', size: 19, color: kind === 'head' ? PRIMARY : undefined }), pPr)}</w:tc>`;
  };
  const row = (cells: string[], kind: 'head' | 'body' | 'total') =>
    `<w:tr>${kind === 'head' ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}${cells.map((c, i) => cell(c, i, kind)).join('')}</w:tr>`;
  const last = b.rows.length - 1;
  return (
    `<w:tbl>${tblPr}<w:tblGrid>${grid}</w:tblGrid>` +
    row(b.header, 'head') +
    b.rows.map((r, i) => row(r, b.total && i === last ? 'total' : 'body')).join('') +
    '</w:tbl>' +
    para('', '<w:spacing w:before="0" w:after="120"/>')
  );
}

function blockXml(b: DocBlock): string {
  switch (b.kind) {
    case 'title':
      return para(runs(b.text, { bold: true, size: 36, color: PRIMARY }), '<w:spacing w:after="60"/>');
    case 'subtitle':
      return para(runs(b.text, { color: MUTED, size: 21 }), '<w:spacing w:after="240"/>');
    case 'heading':
      return para(
        runs(b.text, { bold: true, size: 26, color: PRIMARY }),
        // urutan elemen pPr wajib sesuai skema Word: keepNext, pBdr, spacing
        `<w:keepNext/><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="2" w:color="${HEADER_FILL}"/></w:pBdr><w:spacing w:before="280" w:after="100"/>`,
      );
    case 'para':
      return para(runs(b.text, { bold: b.bold, italic: b.italic, color: b.muted ? MUTED : undefined, size: b.muted ? 19 : undefined }), '<w:spacing w:after="120"/>');
    case 'bullets':
      return b.items.map((t) => para(runs(`•  ${t}`), '<w:spacing w:after="60"/><w:ind w:left="360" w:hanging="240"/>')).join('');
    case 'table':
      return table(b);
  }
}

const STYLES =
  HEAD +
  `<w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/>` +
  '<w:sz w:val="21"/><w:szCs w:val="21"/><w:lang w:val="id-ID"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="80" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
  '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>';

/** File .docx (A4, margin 2 cm) dari blok-blok isi. */
export function buildDocx(blocks: DocBlock[], meta: { title: string; author?: string }): Promise<Buffer> {
  const body =
    blocks.map(blockXml).join('') +
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr>';
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  return buildZip([
    [
      '[Content_Types].xml',
      HEAD +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
        '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
        '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>',
    ],
    [
      '_rels/.rels',
      HEAD +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>',
    ],
    [
      'word/_rels/document.xml.rels',
      HEAD +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
    ],
    ['word/styles.xml', STYLES],
    ['word/document.xml', HEAD + `<w:document xmlns:w="${W}"><w:body>${body}</w:body></w:document>`],
    [
      'docProps/core.xml',
      HEAD +
        '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
        `<dc:title>${esc(meta.title)}</dc:title><dc:creator>${esc(meta.author ?? 'CRM PTSLU')}</dc:creator>` +
        `<dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`,
    ],
  ]);
}
