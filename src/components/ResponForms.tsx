'use client';

import { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { deleteResponRow, saveResponRow } from '@/app/(crm)/respon/actions';
import {
  AKSI_SUGGESTIONS,
  CHAT_CATEGORIES,
  ChatCategory,
  RESPON_PRODUCTS,
  responProductLabel,
  ResponProduct,
  ResponRecord,
  ResponTotals,
  sumRespon,
} from '@/lib/responForm';
import { dateCell, pasteDate, readDateCell } from '@/lib/sheetCells';
import { formatNumber } from '@/utils/formatters';
import { SheetColumn, SheetGrid, SheetSaveResult, SheetValues } from './SheetGrid';

const cell = (n: number) => (n ? formatNumber(n) : <span className="muted-small">-</span>);

function TotalCells({ t }: { t: ResponTotals }) {
  return (
    <>
      <td className="num strong">{cell(t.respon)}</td>
      {CHAT_CATEGORIES.map((k) => (
        <td key={k} className="num">
          {cell(t.perKategori[k])}
        </td>
      ))}
      <td className="num">{cell(t.ditagih)}</td>
      <td className="num">{cell(t.adaHasil)}</td>
    </>
  );
}

type Filter<T extends string> = 'all' | T;
type TagihFilter = 'all' | 'belum' | 'sudah';

/** Halaman monitoring respon: rekap per CS + tabel respon customer yang langsung diisi seperti spreadsheet. */
export function ResponManager({
  month,
  records,
  suggestions,
  defaultTanggal,
  exportQuery,
  view,
  canSetAksi,
}: {
  month: string;
  records: ResponRecord[];
  suggestions: { cs: string[]; aksi: string[] };
  defaultTanggal: string;
  exportQuery: string; // rentang tanggal untuk tombol Export, mis. "dari=...&sampai=..."
  view: 'input' | 'rekap'; // sub menu: tabel isian, atau rekap
  canSetAksi: boolean; // rekomendasi aksi hanya diisi koor / SPV (admin)
}) {
  const [cs, setCs] = useState('all');
  const [produk, setProduk] = useState<Filter<ResponProduct>>('all');
  const [kategori, setKategori] = useState<Filter<ChatCategory>>('all');
  const [tagih, setTagih] = useState<TagihFilter>('all');
  const [query, setQuery] = useState('');

  // Rekap mengikuti semua filter kecuali CS; tabel juga mengikuti filter CS.
  const q = query.trim().toLowerCase();
  const scoped = records.filter(
    (r) =>
      (produk === 'all' || r.produk === produk) &&
      (kategori === 'all' || r.kategori === kategori) &&
      (tagih === 'all' || r.ditagih === (tagih === 'sudah')) &&
      (!q || `${r.nama} ${r.nomor} ${r.kendala} ${r.aksi} ${r.autotext} ${r.hasil}`.toLowerCase().includes(q)),
  );

  const byCs = new Map<string, ResponRecord[]>();
  for (const r of scoped) byCs.set(r.cs, [...(byCs.get(r.cs) ?? []), r]);
  const rekapRows = [...byCs.entries()].map(([name, list]) => ({ name, totals: sumRespon(list) })).sort((a, b) => a.name.localeCompare(b.name));
  const csOptions = [...new Set(records.map((r) => r.cs))].sort();

  // Urut tanggal (lama -> baru) seperti sheet; baris baru diisi di bawah.
  const sheetRecords = useMemo(
    () =>
      [...records]
        .sort((a, b) => (a.tanggal === b.tanggal ? a.id - b.id : a.tanggal < b.tanggal ? -1 : 1))
        .map((r) => ({ id: r.id, values: toValues(r) })),
    [records],
  );
  const columns = useMemo(() => responColumns(month, suggestions, canSetAksi), [month, suggestions, canSetAksi]);

  const toolbar = (
    <div className="filter-bar boxed promo-toolbar">
          <label className="field">
            <span>Nama CS</span>
            <select className="dropdown-select" value={cs} onChange={(e) => setCs(e.currentTarget.value)}>
              <option value="all">Semua CS</option>
              {csOptions.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Produk</span>
            <select className="dropdown-select" value={produk} onChange={(e) => setProduk(e.currentTarget.value as Filter<ResponProduct>)}>
              <option value="all">Semua produk</option>
              {RESPON_PRODUCTS.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Kategori Chat</span>
            <select className="dropdown-select" value={kategori} onChange={(e) => setKategori(e.currentTarget.value as Filter<ChatCategory>)}>
              <option value="all">Semua kategori</option>
              {CHAT_CATEGORIES.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Tagih Hasil</span>
            <select className="dropdown-select" value={tagih} onChange={(e) => setTagih(e.currentTarget.value as TagihFilter)}>
              <option value="all">Semua</option>
              <option value="belum">Belum ditagih</option>
              <option value="sudah">Sudah ditagih</option>
            </select>
          </label>
          <label className="field">
            <span>Cari</span>
            <div className="input-icon">
              <Search size={15} />
              <input className="input-text" value={query} onChange={(e) => setQuery(e.currentTarget.value)} placeholder="Nama, nomor, kendala, hasil..." />
            </div>
          </label>
          <div className="promo-toolbar-actions">
            <a className="btn-ghost" href={`/api/export/respon?${exportQuery}`}>
              <Download size={15} /> Export
            </a>
          </div>
        </div>
  );

  return (
    <>
      {view === 'rekap' ? (
        <section className="table-card">
          {toolbar}
        <div className="table-toolbar">
          <span>
            <strong>Rekap per CS</strong>
            {produk !== 'all' && ` · ${responProductLabel(produk)}`}
            {kategori !== 'all' && ` · ${kategori}`} · klik nama untuk melihat rinciannya
          </span>
        </div>
        <div className="table-wrapper">
          <table className="data-table compact promo-table">
            <thead>
              <tr>
                <th>Nama CS</th>
                <th className="num">Respon</th>
                {CHAT_CATEGORIES.map((k) => (
                  <th key={k} className="num">
                    {k}
                  </th>
                ))}
                <th className="num">Sudah Ditagih</th>
                <th className="num">Ada Hasil</th>
              </tr>
            </thead>
            <tbody>
              {rekapRows.length === 0 && (
                <tr>
                  <td colSpan={CHAT_CATEGORIES.length + 4} className="empty">
                    Belum ada respon bulan ini.
                  </td>
                </tr>
              )}
              {rekapRows.map((r) => (
                <tr key={r.name} className={cs === r.name ? 'row-highlight' : undefined}>
                  <td>
                    <button type="button" className="link strong" onClick={() => setCs(cs === r.name ? 'all' : r.name)}>
                      {r.name}
                    </button>
                  </td>
                  <TotalCells t={r.totals} />
                </tr>
              ))}
            </tbody>
            {rekapRows.length > 0 && (
              <tfoot>
                <tr>
                  <th>Total</th>
                  <TotalCells t={sumRespon(scoped)} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        </section>
      ) : (
      <SheetGrid
        toolbar={toolbar}
        name="respon"
        records={sheetRecords}
        columns={columns}
        defaults={{
          ...EMPTY,
          tanggal: dateCell(defaultTanggal),
          cs: cs === 'all' ? '' : cs,
          produk: produk === 'all' ? 'GM' : produk,
          kategori: kategori === 'all' ? 'First Contact' : kategori,
        }}
        required={['tanggal', 'cs', 'nama', 'kendala']}
        save={(id, v) => saveRow(id, v, month)}
        remove={deleteResponRow}
        deleteLabel={(v) => `respon ${v.nama} (${v.cs}, ${v.tanggal})`}
        filter={(v) =>
          (cs === 'all' || v.cs === cs) &&
          (produk === 'all' || v.produk === produk) &&
          (kategori === 'all' || v.kategori === kategori) &&
          (tagih === 'all' || (v.ditagih === '1') === (tagih === 'sudah')) &&
          (!q || `${v.nama} ${v.nomor} ${v.kendala} ${v.aksi} ${v.autotext} ${v.hasil}`.toLowerCase().includes(q))
        }
        title={
          <>
            <strong>Respon customer</strong>
            {cs !== 'all' && ` · ${cs}`} · langsung ketik di tabel
          </>
        }
        help={
          <>
            Baris baru tersimpan begitu Tanggal, Nama CS, Customer & Kendala terisi.
            {canSetAksi ? ' Rekomendasi Aksi diisi koor / SPV.' : ' Rekomendasi Aksi hanya bisa diisi koor / SPV.'} Centang Tagih bila hasil sudah ditagih.
          </>
        }
      />
      )}
    </>
  );
}

// ================= Kolom tabel isian =================

const EMPTY: SheetValues = {
  tanggal: '',
  cs: '',
  nama: '',
  nomor: '',
  produk: 'GM',
  kategori: 'First Contact',
  kendala: '',
  aksi: '',
  autotext: '',
  ditagih: '',
  hasil: '',
};

function toValues(r: ResponRecord): SheetValues {
  return {
    tanggal: dateCell(r.tanggal),
    cs: r.cs,
    nama: r.nama,
    nomor: r.nomor,
    produk: r.produk,
    kategori: r.kategori,
    kendala: r.kendala,
    aksi: r.aksi,
    autotext: r.autotext,
    ditagih: r.ditagih ? '1' : '',
    hasil: r.hasil,
  };
}

function responColumns(month: string, suggestions: { cs: string[]; aksi: string[] }, canSetAksi: boolean): SheetColumn[] {
  return [
    { key: 'tanggal', label: 'Tanggal', width: 108, kind: 'text', sticky: true, bold: true, placeholder: 'tgl', max: 20, paste: pasteDate(month) },
    { key: 'cs', label: 'Nama CS', width: 112, kind: 'text', sticky: true, upper: true, list: suggestions.cs, placeholder: 'NAMA CS', max: 100 },
    { key: 'nama', label: 'Customer', width: 150, kind: 'text', placeholder: 'Nama customer', max: 150 },
    { key: 'nomor', label: 'Nomor', width: 130, kind: 'text', placeholder: '628...', max: 20 },
    { key: 'produk', label: 'Produk', width: 150, kind: 'select', options: RESPON_PRODUCTS.map((p) => ({ value: p.code, label: p.label })) },
    { key: 'kategori', label: 'Kategori Chat', width: 132, kind: 'select', options: CHAT_CATEGORIES.map((k) => ({ value: k, label: k })) },
    { key: 'kendala', label: 'Kendala / Respon', width: 260, kind: 'area', placeholder: 'Kendala / respon customer', max: 1000 },
    {
      key: 'aksi',
      label: 'Rekomendasi Aksi',
      width: 150,
      kind: 'text',
      upper: true,
      list: [...new Set([...AKSI_SUGGESTIONS, ...suggestions.aksi])],
      max: 200,
      title: 'Diisi koor / SPV',
      disabled: () => !canSetAksi,
    },
    { key: 'autotext', label: 'Autotext', width: 170, kind: 'area', max: 500 },
    { key: 'ditagih', label: 'Tagih', width: 60, kind: 'check', title: 'Sudah tagih hasil' },
    { key: 'hasil', label: 'Hasil', width: 200, kind: 'area', max: 500 },
  ];
}

/** Ubah isian sel tanggal ke format form lalu simpan. */
async function saveRow(id: number | null, v: SheetValues, month: string): Promise<SheetSaveResult> {
  const tanggal = readDateCell(v.tanggal, month);
  if (!tanggal) return { error: 'Tanggal tidak terbaca. Contoh: 05/12/2026, 5 Des, atau 5.' };
  const result = await saveResponRow(id, { ...v, tanggal });
  if (result.error) return result;
  return { id: result.id, values: { tanggal: dateCell(tanggal), nomor: result.nomor ?? v.nomor } };
}
