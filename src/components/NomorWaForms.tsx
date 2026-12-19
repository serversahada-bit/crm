'use client';

import { useActionState, useMemo, useState, useTransition } from 'react';
import { Copy, Download, Upload } from 'lucide-react';
import { copyLatestToDay, deleteNomorSheetRow, importNomorSheet, saveNomorRow } from '@/app/(crm)/nomor-wa/actions';
import {
  countStatus,
  JENIS_DATA_SUGGESTIONS,
  METODE_SUGGESTIONS,
  NOMOR_PRODUCTS,
  NOMOR_STATUSES,
  nomorProductLabel,
  NomorProduct,
  NomorRecord,
  NomorStatus,
  STATUS_TONE,
} from '@/lib/nomorWaForm';
import { dateCell, pasteDate, readDateCell } from '@/lib/sheetCells';
import { formatDate, formatNumber } from '@/utils/formatters';
import { FormMessage, SubmitButton } from './AuthForms';
import { Modal } from './Modal';
import { SheetColumn, SheetGrid, SheetSaveResult, SheetValues } from './SheetGrid';

type Filter<T extends string> = 'all' | T;

function StatusPill({ status }: { status: NomorStatus }) {
  return <span className={`pill tone-${STATUS_TONE[status]}`}>{status}</span>;
}

const cell = (n: number) => (n ? formatNumber(n) : <span className="muted-small">-</span>);

/** Halaman status nomor WA: status terakhir per nomor + tabel status harian yang langsung diisi seperti spreadsheet, dan impor dari sheet. */
export function NomorWaManager({
  month,
  records,
  latest,
  defaultTanggal,
  exportQuery,
  view,
}: {
  month: string;
  records: NomorRecord[];
  latest: NomorRecord[];
  defaultTanggal: string;
  exportQuery: string; // rentang tanggal untuk tombol Export, mis. "dari=...&sampai=..."
  view: 'input' | 'rekap'; // sub menu: tabel isian, atau rekap
}) {
  const [cs, setCs] = useState('all');
  const [nomor, setNomor] = useState('all');
  const [status, setStatus] = useState<Filter<NomorStatus>>('all');
  const [produk, setProduk] = useState<Filter<NomorProduct>>('all');
  const [importOpen, setImportOpen] = useState(false);
  const [copyDate, setCopyDate] = useState(defaultTanggal);
  const [copyMsg, setCopyMsg] = useState('');
  const [copying, startCopy] = useTransition();
  const copyLatest = () =>
    startCopy(async () => {
      setCopyMsg('');
      const res = await copyLatestToDay(copyDate);
      setCopyMsg(res.error ?? res.ok ?? '');
    });
  const nomorOptions = [...new Set([...latest.map((r) => r.nomor), ...records.map((r) => r.nomor)])].sort();
  const latestShown = latest.filter((r) => (cs === 'all' || r.cs === cs) && (produk === 'all' || r.produk === produk));
  const csOptions = [...new Set([...latest.map((r) => r.cs), ...records.map((r) => r.cs)].filter(Boolean))].sort();

  // Urut tanggal (lama -> baru) seperti sheet; baris baru diisi di bawah.
  const sheetRecords = useMemo(
    () =>
      [...records]
        .sort((a, b) => (a.tanggal === b.tanggal ? a.id - b.id : a.tanggal < b.tanggal ? -1 : 1))
        .map((r) => ({ id: r.id, values: toValues(r), note: r.by ? `Diubah ${r.by} ${r.at.slice(0, 16)}` : undefined })),
    [records],
  );
  const columns = nomorColumns(month, csOptions, nomorOptions);

  const toolbar = (
    <div className="filter-bar boxed promo-toolbar">
          <label className="field">
            <span>CS</span>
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
            <span>Nomor</span>
            <select className="dropdown-select" value={nomor} onChange={(e) => setNomor(e.currentTarget.value)}>
              <option value="all">Semua nomor</option>
              {nomorOptions.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Status</span>
            <select className="dropdown-select" value={status} onChange={(e) => setStatus(e.currentTarget.value as Filter<NomorStatus>)}>
              <option value="all">Semua status</option>
              {NOMOR_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Produk</span>
            <select className="dropdown-select" value={produk} onChange={(e) => setProduk(e.currentTarget.value as Filter<NomorProduct>)}>
              <option value="all">Semua produk</option>
              {NOMOR_PRODUCTS.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <div className="promo-toolbar-actions">
            <button type="button" className="btn-ghost" onClick={() => setImportOpen(true)}>
              <Upload size={15} /> Impor
            </button>
            <a className="btn-ghost" href={`/api/export/nomor-wa?${exportQuery}`}>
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
            <strong>Status terakhir per nomor</strong> · jumlah hari per status dihitung untuk bulan yang dipilih · klik nomor untuk melihat
            rinciannya
          </span>
        </div>
        <div className="table-wrapper">
          <table className="data-table compact promo-table">
            <thead>
              <tr>
                <th>Nomor</th>
                <th>CS</th>
                <th>Produk</th>
                <th>Status Terakhir</th>
                <th>Per Tanggal</th>
                {NOMOR_STATUSES.map((s) => (
                  <th key={s} className="num">
                    {s}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {latestShown.length === 0 && (
                <tr>
                  <td colSpan={NOMOR_STATUSES.length + 5} className="empty">
                    Belum ada nomor yang dicatat. Isi di tabel Status harian di bawah, atau klik <strong>Impor</strong>.
                  </td>
                </tr>
              )}
              {latestShown.map((r) => {
                const days = countStatus(records.filter((x) => x.nomor === r.nomor));
                return (
                  <tr key={r.nomor} className={nomor === r.nomor ? 'row-highlight' : undefined}>
                    <td>
                      <button type="button" className="link strong" onClick={() => setNomor(nomor === r.nomor ? 'all' : r.nomor)}>
                        {r.nomor}
                      </button>
                    </td>
                    <td className="nowrap">{r.cs || <span className="muted-small">-</span>}</td>
                    <td className="nowrap">{nomorProductLabel(r.produk)}</td>
                    <td>
                      <StatusPill status={r.status} />
                    </td>
                    <td className="nowrap">{formatDate(r.tanggal)}</td>
                    {NOMOR_STATUSES.map((s) => (
                      <td key={s} className="num">
                        {cell(days[s])}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        </section>
      ) : (
      <SheetGrid
        name="nomor"
        records={sheetRecords}
        columns={columns}
        defaults={{
          ...EMPTY,
          tanggal: dateCell(defaultTanggal),
          cs: cs === 'all' ? '' : cs,
          status: status === 'all' ? 'Aktif' : status,
          produk: produk === 'all' ? 'GM' : produk,
        }}
        required={['tanggal', 'nomor']}
        save={(id, v) => saveRow(id, v, month)}
        remove={deleteNomorSheetRow}
        deleteLabel={(v) => `status ${v.nomor} tanggal ${v.tanggal}`}
        filter={(v) =>
          (cs === 'all' || v.cs === cs) && (nomor === 'all' || v.nomor === nomor) && (status === 'all' || v.status === status) && (produk === 'all' || v.produk === produk)
        }
        title={
          <>
            <strong>Status harian</strong>
            {nomor !== 'all' && ` · ${nomor}`} · langsung ketik di tabel
          </>
        }
        toolbar={
          <>
            {toolbar}
          <div className="filter-bar boxed sheet-copy-bar">
            <label className="field">
              <span>Salin status terakhir ke tanggal</span>
              <input className="input-text" type="date" value={copyDate} onChange={(e) => setCopyDate(e.currentTarget.value)} />
            </label>
            <button type="button" className="btn-ghost" disabled={copying || !copyDate} onClick={copyLatest}>
              <Copy size={15} /> {copying ? 'Menyalin...' : 'Salin semua nomor'}
            </button>
            {copyMsg && <span className="muted-small">{copyMsg}</span>}
          </div>
          </>
        }
        help={
          <>
            Satu baris = status satu nomor di satu tanggal. Update harian: klik <strong>Salin semua nomor</strong> untuk mengisi tanggal itu dengan
            status terakhir tiap nomor (yang aktif 7 hari terakhir), lalu ubah yang berbeda di tabel. Nomor baru: ketik di baris kosong.
          </>
        }
      />
      )}
      <Modal open={importOpen} onClose={() => setImportOpen(false)} title="Impor dari Google Sheet">
        {importOpen && <ImportNomorForm defaultYear={Number(month.slice(0, 4))} />}
      </Modal>
    </>
  );
}

// ================= Kolom tabel isian =================

const EMPTY: SheetValues = { tanggal: '', nomor: '', cs: '', status: 'Aktif', produk: 'GM', metode: '', jenis: '', jumlah: '', catatan: '' };

function toValues(r: NomorRecord): SheetValues {
  return {
    tanggal: dateCell(r.tanggal),
    nomor: r.nomor,
    cs: r.cs,
    status: r.status,
    produk: r.produk,
    metode: r.metode,
    jenis: r.jenisData,
    jumlah: r.jumlah,
    catatan: r.catatan,
  };
}

function nomorColumns(month: string, csList: string[], nomorList: string[]): SheetColumn[] {
  return [
    { key: 'tanggal', label: 'Tanggal', width: 108, kind: 'text', sticky: true, bold: true, placeholder: 'tgl', max: 20, paste: pasteDate(month) },
    { key: 'nomor', label: 'Nomor', width: 140, kind: 'text', sticky: true, list: nomorList, placeholder: '628...', max: 20 },
    { key: 'cs', label: 'CS', width: 120, kind: 'text', upper: true, list: csList, max: 100 },
    { key: 'status', label: 'Status', width: 120, kind: 'select', bold: true, options: NOMOR_STATUSES.map((x) => ({ value: x, label: x })) },
    { key: 'produk', label: 'Produk', width: 150, kind: 'select', options: NOMOR_PRODUCTS.map((p) => ({ value: p.code, label: p.label })) },
    { key: 'metode', label: 'Metode', width: 110, kind: 'text', list: METODE_SUGGESTIONS, max: 50 },
    { key: 'jenis', label: 'Jenis Data', width: 140, kind: 'text', list: JENIS_DATA_SUGGESTIONS, max: 100 },
    { key: 'jumlah', label: 'Jumlah', width: 120, kind: 'text', placeholder: 'mis. 100 nomor', max: 100 },
    { key: 'catatan', label: 'Catatan', width: 220, kind: 'area', max: 300 },
  ];
}

/** Ubah isian sel tanggal ke format asli lalu simpan. */
async function saveRow(id: number | null, v: SheetValues, month: string): Promise<SheetSaveResult> {
  const tanggal = readDateCell(v.tanggal, month);
  if (!tanggal) return { error: 'Tanggal tidak terbaca. Contoh: 05/12/2026, 5 Des, atau 5.' };
  const result = await saveNomorRow(id, { ...v, tanggal });
  if (result.error) return result;
  return { id: result.id, values: { tanggal: dateCell(tanggal), nomor: result.nomor ?? v.nomor } };
}

function ImportNomorForm({ defaultYear }: { defaultYear: number }) {
  const [state, action] = useActionState(importNomorSheet, undefined);
  return (
    <form action={action} className="auth-form" key={state?.ok}>
      <div className="form-row">
        <label className="field">
          <span>Nama CS (tab yang ditempel)</span>
          <input className="input-text" name="cs" placeholder="mis. SHERLY" maxLength={100} required />
        </label>
        <label className="field">
          <span>Tahun data</span>
          <input className="input-text" type="number" name="tahun" defaultValue={defaultYear} min={2020} max={2100} required />
        </label>
      </div>
      <label className="field">
        <span>Tempel data dari Google Sheet</span>
        <textarea className="input-text promo-import" name="data" rows={8} required placeholder={'01 Okt\t6281246702469\tAktif\tManual\t\tGM'} />
      </label>
      <p className="muted-small">
        Buka tab milik satu CS, blok kolom Tanggal sampai Jumlah, lalu Ctrl+C dan tempel di sini. Tanggal yang kosong ikut tanggal di atasnya; tanggal
        seperti &quot;01 Okt&quot; memakai tahun di atas. Tanggal + nomor yang sudah ada akan ditimpa.
      </p>
      <FormMessage state={state} />
      <SubmitButton pending="Mengimpor...">Impor</SubmitButton>
    </form>
  );
}
