'use client';

import { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { deleteBlastRow, saveBlastRow } from '@/app/(crm)/blasting/actions';
import {
  BLAST_PRODUCTS,
  BLAST_RITME,
  BLAST_TYPES,
  blastProductLabel,
  BlastProduct,
  BlastRecord,
  BlastTotals,
  BlastType,
  deliveryRate,
  sumBlast,
} from '@/lib/blastingForm';
import { parseMoney } from '@/lib/promoForm';
import { dateCell, pasteDate, readDateCell, readTimeCell, timeCell } from '@/lib/sheetCells';
import { formatNumber, formatPercent } from '@/utils/formatters';
import { SheetColumn, SheetGrid, SheetSaveResult, SheetValues } from './SheetGrid';

const cell = (n: number) => (n ? formatNumber(n) : <span className="muted-small">-</span>);
const rateText = (v: { jumlah: number; terblast: number }) => {
  const rate = deliveryRate(v);
  return rate === null ? '' : formatPercent(rate, 1);
};

function TotalCells({ t }: { t: BlastTotals }) {
  return (
    <>
      <td className="num">{cell(t.jumlah)}</td>
      <td className="num">{cell(t.terblast)}</td>
      <td className="num">{rateText(t)}</td>
    </>
  );
}

type Filter<T extends string> = 'all' | T;

/** Halaman jadwal blasting: rekap per CS + tabel kegiatan blast yang langsung diisi seperti spreadsheet. */
export function BlastingManager({
  month,
  records,
  suggestions,
  defaultTanggal,
  exportQuery,
  view,
}: {
  month: string;
  records: BlastRecord[];
  suggestions: { cs: string[]; nomorWa: string[] };
  defaultTanggal: string;
  exportQuery: string; // rentang tanggal untuk tombol Export, mis. "dari=...&sampai=..."
  view: 'input' | 'rekap'; // sub menu: tabel isian, atau rekap
}) {
  const [cs, setCs] = useState('all');
  const [tipe, setTipe] = useState<Filter<BlastType>>('all');
  const [produk, setProduk] = useState<Filter<BlastProduct>>('all');
  const [query, setQuery] = useState('');

  // Rekap mengikuti filter tipe, produk & pencarian; tabel juga mengikuti filter CS.
  const q = query.trim().toLowerCase();
  const scoped = records.filter(
    (r) =>
      (tipe === 'all' || r.tipe === tipe) &&
      (produk === 'all' || r.produk === produk) &&
      (!q || `${r.data} ${r.ritme} ${r.nomorWa} ${r.feedback}`.toLowerCase().includes(q)),
  );

  const byCs = new Map<string, BlastRecord[]>();
  for (const r of scoped) byCs.set(r.cs, [...(byCs.get(r.cs) ?? []), r]);
  const rekapRows = [...byCs.entries()].map(([name, list]) => ({ name, totals: sumBlast(list) })).sort((a, b) => a.name.localeCompare(b.name));
  const csOptions = [...new Set(records.map((r) => r.cs))].sort();

  // Urut tanggal (lama -> baru) seperti sheet; baris baru diisi di bawah.
  const sheetRecords = useMemo(
    () =>
      [...records]
        .sort((a, b) => (a.tanggal === b.tanggal ? a.id - b.id : a.tanggal < b.tanggal ? -1 : 1))
        .map((r) => ({ id: r.id, values: toValues(r), note: r.by ? `Diubah ${r.by} ${r.at.slice(0, 16)}` : undefined })),
    [records],
  );
  const columns = useMemo(() => blastColumns(month, suggestions), [month, suggestions]);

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
            <span>Tipe</span>
            <select className="dropdown-select" value={tipe} onChange={(e) => setTipe(e.currentTarget.value as Filter<BlastType>)}>
              <option value="all">Semua tipe</option>
              {BLAST_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Produk</span>
            <select className="dropdown-select" value={produk} onChange={(e) => setProduk(e.currentTarget.value as Filter<BlastProduct>)}>
              <option value="all">Semua produk</option>
              {BLAST_PRODUCTS.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Cari</span>
            <div className="input-icon">
              <Search size={15} />
              <input className="input-text" value={query} onChange={(e) => setQuery(e.currentTarget.value)} placeholder="Data, nomor WA, feedback..." />
            </div>
          </label>
          <div className="promo-toolbar-actions">
            <a className="btn-ghost" href={`/api/export/blasting?${exportQuery}`}>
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
            {produk !== 'all' && ` · ${blastProductLabel(produk)}`}
            {tipe !== 'all' && ` · ${tipe}`} · klik nama untuk melihat rinciannya
          </span>
        </div>
        <div className="table-wrapper">
          <table className="data-table compact promo-table">
            <thead>
              <tr>
                <th>Nama CS</th>
                <th className="num">Blast</th>
                <th className="num">Jumlah Data</th>
                <th className="num">Ter-Blast</th>
                <th className="num">% Terkirim</th>
              </tr>
            </thead>
            <tbody>
              {rekapRows.length === 0 && (
                <tr>
                  <td colSpan={5} className="empty">
                    Belum ada blasting bulan ini.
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
                  <td className="num">{formatNumber(r.totals.blast)}x</td>
                  <TotalCells t={r.totals} />
                </tr>
              ))}
            </tbody>
            {rekapRows.length > 0 && (
              <tfoot>
                <tr>
                  <th>Total</th>
                  <td className="num">{formatNumber(scoped.length)}x</td>
                  <TotalCells t={sumBlast(scoped)} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        </section>
      ) : (
      <SheetGrid
        toolbar={toolbar}
        name="blast"
        records={sheetRecords}
        columns={columns}
        defaults={{
          ...EMPTY,
          tanggal: dateCell(defaultTanggal),
          cs: cs === 'all' ? '' : cs,
          tipe: tipe === 'all' ? 'Promo' : tipe,
          produk: produk === 'all' ? 'GM' : produk,
        }}
        required={['tanggal', 'cs', 'data']}
        save={(id, v) => saveRow(id, v, month)}
        remove={deleteBlastRow}
        deleteLabel={(v) => `blast ${v.cs} - ${blastProductLabel(v.produk)} ${v.tanggal}`}
        filter={(v) =>
          (cs === 'all' || v.cs === cs) &&
          (tipe === 'all' || v.tipe === tipe) &&
          (produk === 'all' || v.produk === produk) &&
          (!q || `${v.data} ${v.ritme} ${v.nomor_wa} ${v.feedback}`.toLowerCase().includes(q))
        }
        title={
          <>
            <strong>Jadwal blasting</strong>
            {cs !== 'all' && ` · ${cs}`} · langsung ketik di tabel
          </>
        }
        footer={(rows) => {
          const t = rows.reduce((s, v) => ({ jumlah: s.jumlah + parseMoney(v.jumlah), terblast: s.terblast + parseMoney(v.terblast) }), { jumlah: 0, terblast: 0 });
          return { jumlah: formatNumber(t.jumlah), terblast: formatNumber(t.terblast), persen: rateText(t) };
        }}
        help={
          <>
            Baris baru tersimpan begitu Tanggal, Nama CS & Data terisi. Tanggal boleh 05/12/2026, 5 Des, atau cukup 5. Jam boleh 08.00, 8:00, atau
            0800. Ritme hanya diisi untuk tipe Ritme.
          </>
        }
      />
      )}
    </>
  );
}

// ================= Kolom tabel isian =================

const EMPTY = { tanggal: '', cs: '', tipe: 'Promo', ritme: '', produk: 'GM', data: '', mulai: '', selesai: '', jumlah: '', terblast: '', nomor_wa: '', feedback: '' };

function toValues(r: BlastRecord): SheetValues {
  return {
    tanggal: dateCell(r.tanggal),
    cs: r.cs,
    tipe: r.tipe,
    ritme: r.ritme,
    produk: r.produk,
    data: r.data,
    mulai: timeCell(r.mulai),
    selesai: timeCell(r.selesai),
    jumlah: r.jumlah ? formatNumber(r.jumlah) : '',
    terblast: r.terblast ? formatNumber(r.terblast) : '',
    nomor_wa: r.nomorWa,
    feedback: r.feedback,
  };
}

function blastColumns(month: string, suggestions: { cs: string[]; nomorWa: string[] }): SheetColumn[] {
  return [
    { key: 'tanggal', label: 'Tanggal', width: 108, kind: 'text', sticky: true, bold: true, placeholder: 'tgl', max: 20, paste: pasteDate(month) },
    { key: 'cs', label: 'Nama CS', width: 120, kind: 'text', sticky: true, upper: true, list: suggestions.cs, placeholder: 'NAMA CS', max: 100 },
    { key: 'tipe', label: 'Tipe', width: 112, kind: 'select', options: BLAST_TYPES.map((t) => ({ value: t, label: t })) },
    { key: 'ritme', label: 'Ritme', width: 130, kind: 'text', list: BLAST_RITME, max: 50, disabled: (v) => v.tipe !== 'Ritme' },
    { key: 'produk', label: 'Produk', width: 150, kind: 'select', options: BLAST_PRODUCTS.map((p) => ({ value: p.code, label: p.label })) },
    { key: 'data', label: 'Data', width: 200, kind: 'area', placeholder: 'mis. RO 1 UP SEPT', max: 200 },
    { key: 'mulai', label: 'Mulai', width: 70, kind: 'text', placeholder: '08.00', max: 5 },
    { key: 'selesai', label: 'Selesai', width: 70, kind: 'text', placeholder: '10.00', max: 5 },
    { key: 'jumlah', label: 'Jumlah Data', width: 96, kind: 'num' },
    { key: 'terblast', label: 'Ter-Blast', width: 96, kind: 'num' },
    { key: 'persen', label: '% Terkirim', width: 86, kind: 'calc', calc: (v) => rateText({ jumlah: parseMoney(v.jumlah), terblast: parseMoney(v.terblast) }) },
    { key: 'nomor_wa', label: 'Nomor WA', width: 140, kind: 'text', upper: true, list: ['MEKARI', ...suggestions.nomorWa.filter((w) => w !== 'MEKARI')], max: 50 },
    { key: 'feedback', label: 'Feedback', width: 220, kind: 'area', max: 500 },
  ];
}

/** Ubah isian sel ke format form (tanggal ISO, jam HH:MM) lalu simpan. */
async function saveRow(id: number | null, v: SheetValues, month: string): Promise<SheetSaveResult> {
  const tanggal = readDateCell(v.tanggal, month);
  if (!tanggal) return { error: 'Tanggal tidak terbaca. Contoh: 05/12/2026, 5 Des, atau 5.' };
  const mulai = readTimeCell(v.mulai);
  const selesai = readTimeCell(v.selesai);
  if (mulai === null || selesai === null) return { error: 'Format jam tidak valid, contoh 08.00 atau 13.30.' };
  const result = await saveBlastRow(id, { ...v, tanggal, mulai, selesai });
  return result.error ? result : { ...result, values: { tanggal: dateCell(tanggal), mulai: timeCell(mulai), selesai: timeCell(selesai) } };
}
