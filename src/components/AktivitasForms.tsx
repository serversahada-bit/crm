'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { stableKeys } from '@/lib/rowKeys';
import { useUndo } from '@/lib/useUndo';
import { newSaveToken, SAVE_FAILED, withRetry } from '@/lib/retry';
import type { ClipboardEvent, KeyboardEvent } from 'react';
import Form from 'next/form';
import Link from 'next/link';
import { AlertCircle, Check, ChevronLeft, ChevronRight, Download, ExternalLink, Loader2, Search, Trash2, Upload } from 'lucide-react';
import { deleteAktivitasRow, importAktivitasSheet, saveAktivitasRow } from '@/app/(crm)/aktivitas/actions';
import {
  AKTIVITAS_STATUSES,
  AKTIVITAS_TONE,
  AktivitasRecord,
  AktivitasStatus,
  dotTime,
  parseStatus,
  parseTime,
  POSISI_SUGGESTIONS,
  splitLinks,
} from '@/lib/aktivitasForm';
import { splitSheetLine } from '@/lib/promoForm';
import { formatDate, formatNumber } from '@/utils/formatters';
import { FormMessage, SubmitButton } from './AuthForms';
import { Modal } from './Modal';
import { InputModeToggle, useInputMode } from './InputMode';
import { SheetColumn, SheetGrid, SheetValues } from './SheetGrid';

type Person = { nama: string; posisi: string; terakhir: string };
type Filter<T extends string> = 'all' | T;

const cell = (n: number) => (n ? formatNumber(n) : <span className="muted-small">-</span>);
const jam = (mulai: string, selesai: string) => (mulai || selesai ? `${dotTime(mulai) || '?'} - ${dotTime(selesai) || '?'}` : '');

// ================= Tabel isian (seperti spreadsheet) =================

type Col = 'nama' | 'posisi' | 'aktivitas' | 'status' | 'mulai' | 'selesai' | 'remarks' | 'feedback';

/** Urutan kolom sama dengan sheet lama (NAME ... FEEDBACK), jadi hasil copy dari Google Sheet bisa langsung ditempel. */
const COLUMNS: { key: Col; label: string; className: string; placeholder?: string }[] = [
  { key: 'nama', label: 'Nama', className: 'col-nama' },
  { key: 'posisi', label: 'Posisi', className: 'col-posisi' },
  { key: 'aktivitas', label: 'Aktivitas', className: 'col-aktivitas', placeholder: 'Ketik aktivitas...' },
  { key: 'status', label: 'Status', className: 'col-status' },
  { key: 'mulai', label: 'Mulai', className: 'col-jam', placeholder: '08.00' },
  { key: 'selesai', label: 'Selesai', className: 'col-jam', placeholder: '10.00' },
  { key: 'remarks', label: 'Remarks (link / catatan)', className: 'col-remarks' },
  { key: 'feedback', label: 'Feedback', className: 'col-feedback' },
];
const TEXTAREA_COLS: Col[] = ['aktivitas', 'remarks', 'feedback'];
const TEXT_AREA: string[] = TEXTAREA_COLS;
const BLANK_ROWS = 3;

type RowState = 'idle' | 'dirty' | 'saving' | 'error';

interface GridRow {
  key: string;
  id: number | null;
  nama: string;
  posisi: string;
  aktivitas: string;
  status: AktivitasStatus;
  mulai: string; // seperti yang diketik, mis. "08.00"
  selesai: string;
  remarks: string;
  feedback: string;
  state: RowState;
  error: string;
  by: string;
  at: string;
}

let keySeq = 0;
const newKey = () => `r${Date.now().toString(36)}${(keySeq++).toString(36)}`;

function fromRecord(r: AktivitasRecord): GridRow {
  return {
    key: `id${r.id}`,
    id: r.id,
    nama: r.nama,
    posisi: r.posisi,
    aktivitas: r.aktivitas,
    status: r.status,
    mulai: dotTime(r.mulai),
    selesai: dotTime(r.selesai),
    remarks: r.remarks,
    feedback: r.feedback,
    state: 'idle',
    error: '',
    by: r.by,
    at: r.at,
  };
}

function blankRow(): GridRow {
  return {
    key: newKey(),
    id: null,
    nama: '',
    posisi: '',
    aktivitas: '',
    status: 'Done',
    mulai: '',
    selesai: '',
    remarks: '',
    feedback: '',
    state: 'idle',
    error: '',
    by: '',
    at: '',
  };
}

/** Baris kosong = belum disimpan dan belum ada aktivitas/remarks/feedback (nama, posisi, status, jam saja tidak dihitung). */
const isBlank = (r: GridRow) => !r.id && !r.aktivitas.trim() && !r.remarks.trim() && !r.feedback.trim();

/** Pastikan selalu ada beberapa baris kosong di bawah untuk diisi. */
function withBlanks(rows: GridRow[]): GridRow[] {
  let trailing = 0;
  for (let i = rows.length - 1; i >= 0 && isBlank(rows[i]); i--) trailing++;
  return trailing >= BLANK_ROWS ? rows : [...rows, ...Array.from({ length: BLANK_ROWS - trailing }, blankRow)];
}

const sameContent = (a: GridRow, b: GridRow) => COLUMNS.every((c) => a[c.key] === b[c.key]);

/** Halaman daily activity satu tanggal: rekap per orang, daftar yang belum mengisi, tabel isian langsung, impor. */
export function AktivitasManager({
  tanggal,
  prevDay,
  nextDay,
  records,
  people,
  names,
  myName,
  view,
  initialNama = 'all',
  exportQuery,
  rangeLabel,
}: {
  tanggal: string;
  prevDay: string;
  nextDay: string;
  records: AktivitasRecord[];
  people: Person[];
  names: string[];
  myName: string;
  view: 'input' | 'rekap'; // sub menu: tabel isian, atau rekap per orang
  initialNama?: string;
  exportQuery: string; // rentang untuk tombol Export
  rangeLabel?: string; // judul rekap bila memakai rentang tanggal
}) {
  const [nama, setNama] = useState(initialNama);
  const [status, setStatus] = useState<Filter<AktivitasStatus>>('all');
  const [query, setQuery] = useState('');
  const [importOpen, setImportOpen] = useState(false);

  const [rows, setRowsState] = useState<GridRow[]>(() => stableKeys(withBlanks(records.map(fromRecord)), 'r'));
  const rowsRef = useRef(rows);
  const setRows = (next: GridRow[]) => {
    rowsRef.current = withBlanks(next);
    setRowsState(rowsRef.current);
  };
  const patch = (key: string, p: Partial<GridRow>) => setRows(rowsRef.current.map((r) => (r.key === key ? { ...r, ...p } : r)));

  const inflight = useRef(new Set<string>());
  // Tiket baris baru (anti dobel saat simpan diulang otomatis), per baris sampai baris itu punya id.
  const tokens = useRef(new Map<string, string>());
  const tokenFor = (key: string) => {
    let t = tokens.current.get(key);
    if (!t) tokens.current.set(key, (t = newSaveToken()));
    return t;
  };
  const again = useRef(new Set<string>());
  const deleted = useRef(new Set<number>());
  const gridRef = useRef<HTMLTableSectionElement>(null);
  const focusValue = useRef('');

  // Data terbaru dari server (setelah simpan / orang lain mengubah): baris yang sedang tidak diedit ikut diperbarui.
  useEffect(() => {
    const server = new Map(records.map((r) => [r.id, r]));
    const local = new Set<number>();
    const merged: GridRow[] = [];
    for (const row of rowsRef.current) {
      if (row.id === null) {
        merged.push(row);
        continue;
      }
      local.add(row.id);
      const rec = server.get(row.id);
      if (row.state !== 'idle') merged.push(row);
      else if (rec) merged.push({ ...fromRecord(rec), key: row.key });
      // idle & tidak ada di server = dihapus orang lain
    }
    const added = records.filter((r) => !local.has(r.id) && !deleted.current.has(r.id)).map(fromRecord);
    if (added.length) {
      const firstBlank = merged.findIndex((r) => r.id === null && isBlank(r));
      merged.splice(firstBlank === -1 ? merged.length : firstBlank, 0, ...added);
    }
    rowsRef.current = withBlanks(merged);
    setRowsState(rowsRef.current);
  }, [records]);

  // Peringatan bila menutup halaman saat masih ada yang belum tersimpan.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (rowsRef.current.some((r) => r.state === 'dirty' || r.state === 'saving')) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  const posisiOf = (n: string) => people.find((p) => p.nama === n.trim().toUpperCase())?.posisi ?? '';
  const defaultNama = nama !== 'all' ? nama : myName;
  const { mode: inputMode } = useInputMode();

  /** Isian otomatis saat baris kosong mulai diisi: nama (filter / akun sendiri), posisi, dan jam mulai = jam selesai terakhir orang itu. */
  function prefill(row: GridRow): Partial<GridRow> {
    const n = row.nama.trim() || defaultNama;
    const p: Partial<GridRow> = {};
    if (!row.nama.trim() && n) p.nama = n;
    if (!row.posisi.trim()) {
      const same = rowsRef.current.filter((r) => r.nama === n && r.posisi).pop();
      p.posisi = same?.posisi || posisiOf(n);
    }
    return p;
  }

  function lastSelesai(n: string, exceptKey: string): string {
    const ends = rowsRef.current
      .filter((r) => r.key !== exceptKey && r.nama === n && parseTime(r.selesai))
      .map((r) => parseTime(r.selesai))
      .sort();
    return ends.length ? dotTime(ends[ends.length - 1]) : '';
  }

  function edit(key: string, col: Col, value: string) {
    const row = rowsRef.current.find((r) => r.key === key);
    if (!row) return;
    let next: GridRow = { ...row, [col]: value, state: 'dirty', error: '' };
    if (isBlank(row) && !isBlank(next)) {
      next = { ...next, ...prefill(next) };
      if (!next.mulai && col !== 'mulai') next.mulai = lastSelesai(next.nama, key);
    }
    if (col === 'nama' && !row.posisi) next.posisi = posisiOf(value);
    if (isBlank(next) && !next.id) next.state = 'idle';
    history.record(key, row, next);
    patch(key, next);
  }

  async function save(key: string) {
    const row = rowsRef.current.find((r) => r.key === key);
    if (!row || row.state !== 'dirty') return;
    if (inflight.current.has(key)) {
      again.current.add(key);
      return;
    }
    const nm = row.nama.trim();
    const akt = row.aktivitas.trim();
    if (!row.id && (!nm || !akt)) {
      // Baris baru belum lengkap: tunggu sampai Nama & Aktivitas terisi.
      if (!isBlank(row)) patch(key, { error: !nm ? 'Isi Nama supaya baris ini tersimpan.' : 'Isi Aktivitas supaya baris ini tersimpan.' });
      return;
    }
    const mulai = row.mulai.trim() ? parseTime(row.mulai) : '';
    const selesai = row.selesai.trim() ? parseTime(row.selesai) : '';
    if ((row.mulai.trim() && !mulai) || (row.selesai.trim() && !selesai)) {
      patch(key, { state: 'error', error: 'Format jam tidak valid, contoh 08.00 atau 13.30.' });
      return;
    }
    const sent = row;
    inflight.current.add(key);
    patch(key, { state: 'saving', error: '' });
    let result: { id?: number; error?: string };
    try {
      result = await withRetry(() =>
        saveAktivitasRow({
          id: row.id,
          token: row.id ? undefined : tokenFor(key),
          tanggal,
          nama: nm,
          posisi: row.posisi,
          aktivitas: akt,
          status: row.status,
          mulai,
          selesai,
          remarks: row.remarks,
          feedback: row.feedback,
        }),
      );
    } catch {
      result = { error: SAVE_FAILED };
    }
    inflight.current.delete(key);
    if (result.id) tokens.current.delete(key);
    const now = rowsRef.current.find((r) => r.key === key);
    if (!now) return; // baris sudah dihapus
    const changed = !sameContent(now, sent);
    if (result.error) {
      patch(key, { state: changed ? 'dirty' : 'error', error: result.error });
    } else {
      patch(key, {
        id: result.id ?? now.id,
        nama: changed ? now.nama : nm.toUpperCase(),
        posisi: changed ? now.posisi : now.posisi.trim().toUpperCase(),
        mulai: changed ? now.mulai : dotTime(mulai),
        selesai: changed ? now.selesai : dotTime(selesai),
        state: changed ? 'dirty' : 'idle',
        error: '',
      });
    }
    if (again.current.delete(key) || changed) void save(key);
  }

  async function remove(row: GridRow, ask = true) {
    if (row.id && ask && !confirm(`Hapus aktivitas ${row.nama}: ${row.aktivitas.slice(0, 40)}?`)) return;
    setRows(rowsRef.current.filter((r) => r.key !== row.key));
    if (row.id) {
      deleted.current.add(row.id);
      try {
        await deleteAktivitasRow(row.id);
      } catch {
        alert('Gagal menghapus. Muat ulang halaman lalu coba lagi.');
      }
    }
  }

  // Ctrl+Z / Ctrl+Y: kembalikan isian baris lalu simpan (baris baru yang jadi kosong lagi dihapus).
  const history = useUndo(gridRef, (key, vals) => {
    for (const [col, v] of Object.entries(vals)) edit(key, col as Col, String(v ?? ''));
    const now = rowsRef.current.find((r) => r.key === key);
    if (!now) return;
    if (now.id && isBlank({ ...now, id: null })) void remove(now, false);
    else void save(key);
  });

  // ----- tampilan -----
  const q = query.trim().toLowerCase();
  const matches = (r: GridRow) => (status === 'all' || r.status === status) && (!q || `${r.aktivitas} ${r.remarks} ${r.feedback}`.toLowerCase().includes(q));
  // Baris yang sedang diedit / belum tersimpan tetap tampil walau tidak cocok filter, supaya tidak hilang saat diketik.
  const visible = rows.filter((r) => r.id === null || r.state !== 'idle' || (matches(r) && (nama === 'all' || r.nama === nama)));

  const saved = rows.filter((r) => r.id !== null && matches(r));
  const byName = new Map<string, GridRow[]>();
  for (const r of saved) byName.set(r.nama, [...(byName.get(r.nama) ?? []), r]);
  const rekap = [...byName.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([n, list]) => {
      const count = Object.fromEntries(AKTIVITAS_STATUSES.map((s) => [s, list.filter((r) => r.status === s).length])) as Record<AktivitasStatus, number>;
      const starts = list.map((r) => parseTime(r.mulai)).filter(Boolean).sort();
      const ends = list.map((r) => parseTime(r.selesai)).filter(Boolean).sort();
      return { nama: n, posisi: list.find((r) => r.posisi)?.posisi ?? '', total: list.length, count, jam: jam(starts[0] ?? '', ends[ends.length - 1] ?? '') };
    });
  const filled = new Set(rows.filter((r) => r.id !== null).map((r) => r.nama));
  const missing = people.filter((p) => !filled.has(p.nama));
  const nameOptions = [...new Set([...rows.filter((r) => r.id !== null).map((r) => r.nama), ...people.map((p) => p.nama), ...names])].sort();
  const unsaved = rows.filter((r) => r.state === 'dirty' || r.state === 'saving').length;
  const errors = rows.filter((r) => r.error).length;

  const focusCell = (rowIdx: number, colIdx: number) => {
    const el = gridRef.current?.querySelector<HTMLElement>(`[data-cell="${rowIdx}-${colIdx}"]`);
    el?.focus();
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) el.select();
  };

  function onKeyDown(e: KeyboardEvent<HTMLElement>, rowIdx: number, colIdx: number, key: string, col: Col) {
    const isSelect = e.currentTarget instanceof HTMLSelectElement;
    if (e.key === 'Enter' && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      void save(key);
      focusCell(rowIdx + 1, colIdx);
    } else if (e.key === 'ArrowDown' && !isSelect) {
      e.preventDefault();
      focusCell(rowIdx + 1, colIdx);
    } else if (e.key === 'ArrowUp' && !isSelect) {
      e.preventDefault();
      focusCell(rowIdx - 1, colIdx);
    } else if (e.key === 'Escape') {
      edit(key, col, focusValue.current);
      (e.currentTarget as HTMLElement).blur();
    }
  }

  /** Tempel beberapa sel sekaligus (copy dari Google Sheet / Excel): diisi mulai dari sel ini ke kanan & ke bawah. */
  function onPaste(e: ClipboardEvent<HTMLElement>, rowIdx: number, colIdx: number) {
    const text = e.clipboardData.getData('text/plain');
    if (!text.includes('\t') && !text.includes('\n')) return; // satu sel: tempel biasa
    e.preventDefault();
    const lines = text.replace(/\r?\n$/, '').split(/\r?\n/);
    const targetKeys = visible.map((r) => r.key);
    let work = [...rowsRef.current];
    const touched: string[] = [];
    let carryNama = '';
    let carryPosisi = '';
    let lineNo = 0;
    for (const line of lines) {
      const cells = splitSheetLine(line).map((x) => x.trim());
      const at = (k: Col) => {
        const i = COLUMNS.findIndex((c) => c.key === k) - colIdx;
        return i >= 0 && i < cells.length ? cells[i] : undefined;
      };
      if (/^(name|nama)$/i.test(at('nama') ?? '') || /^(activities|aktivitas)$/i.test(at('aktivitas') ?? '')) continue; // baris judul
      if (!cells.some(Boolean)) continue;
      const key = targetKeys[rowIdx + lineNo];
      let current = key ? work.find((r) => r.key === key) : undefined;
      if (!current) {
        current = blankRow();
        work.push(current);
      }
      const next: GridRow = { ...current, state: 'dirty', error: '' };
      cells.forEach((value, j) => {
        const col = COLUMNS[colIdx + j]?.key;
        if (!col) return;
        if (col === 'status') next.status = parseStatus(value) ?? next.status;
        else if (col === 'mulai' || col === 'selesai') next[col] = parseTime(value) ? dotTime(parseTime(value)) : value;
        else if (col === 'nama' || col === 'posisi') next[col] = value.toUpperCase();
        else next[col] = value;
      });
      // Sel nama/posisi yang digabung di sheet tertempel kosong: ikut baris di atasnya.
      if (at('nama') !== undefined) {
        if (next.nama) carryNama = next.nama;
        else next.nama = carryNama;
      }
      if (at('posisi') !== undefined) {
        if (next.posisi) carryPosisi = next.posisi;
        else next.posisi = carryPosisi || posisiOf(next.nama);
      }
      if (!isBlank(next)) Object.assign(next, prefill(next));
      history.record(next.key, current, next); // satu tempel = satu langkah Ctrl+Z
      work = work.map((r) => (r.key === next.key ? next : r));
      touched.push(next.key);
      lineNo++;
    }
    rowsRef.current = work;
    setRows(rowsRef.current);
    for (const k of touched) void save(k);
  }

  const toolbar = (
    <div className="filter-bar boxed promo-toolbar">
          {view !== 'rekap' && (
          <Form action="" className="filter-bar">
            <label className="field">
              <span>Tanggal</span>
              <div className="day-nav">
                <Link className="icon-link" href={`?tanggal=${prevDay}`} title="Hari sebelumnya" aria-label="Hari sebelumnya">
                  <ChevronLeft size={16} />
                </Link>
                <input
                  className="input-text"
                  type="date"
                  name="tanggal"
                  defaultValue={tanggal}
                  key={tanggal}
                  required
                  onChange={(e) => e.currentTarget.value && e.currentTarget.form?.requestSubmit()}
                />
                <Link className="icon-link" href={`?tanggal=${nextDay}`} title="Hari berikutnya" aria-label="Hari berikutnya">
                  <ChevronRight size={16} />
                </Link>
              </div>
            </label>
          </Form>
          )}
          <label className="field">
            <span>Nama</span>
            <select className="dropdown-select" value={nama} onChange={(e) => setNama(e.currentTarget.value)}>
              <option value="all">Semua orang</option>
              {nameOptions.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Status</span>
            <select className="dropdown-select" value={status} onChange={(e) => setStatus(e.currentTarget.value as Filter<AktivitasStatus>)}>
              <option value="all">Semua status</option>
              {AKTIVITAS_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Cari</span>
            <div className="input-icon">
              <Search size={15} />
              <input className="input-text" value={query} onChange={(e) => setQuery(e.currentTarget.value)} placeholder="Aktivitas, remarks..." />
            </div>
          </label>
          <div className="promo-toolbar-actions">
            <button type="button" className="btn-ghost" onClick={() => setImportOpen(true)} title="Ganti aktivitas satu tanggal dengan data tempelan dari Google Sheet">
              <Upload size={15} /> Impor
            </button>
            <a className="btn-ghost" href={`/api/export/aktivitas?${exportQuery}`} title="Export aktivitas (rentang tanggal yang dipilih / bulan ini)">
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
            <strong>Rekap per orang · {rangeLabel ?? formatDate(tanggal)}</strong> · klik nama untuk mengisi aktivitasnya
          </span>
        </div>
        <div className="table-wrapper">
          <table className="data-table compact promo-table">
            <thead>
              <tr>
                <th>Nama</th>
                <th>Posisi</th>
                <th className="num">Aktivitas</th>
                {AKTIVITAS_STATUSES.map((s) => (
                  <th key={s} className="num">
                    {s}
                  </th>
                ))}
                <th>Jam Kerja</th>
              </tr>
            </thead>
            <tbody>
              {rekap.length === 0 && (
                <tr>
                  <td colSpan={AKTIVITAS_STATUSES.length + 4} className="empty">
                    Belum ada aktivitas di tanggal ini.
                  </td>
                </tr>
              )}
              {rekap.map((r) => (
                <tr key={r.nama} className={nama === r.nama ? 'row-highlight' : undefined}>
                  <td>
                    <Link className="link strong" href={`/aktivitas/isi?tanggal=${tanggal}&nama=${encodeURIComponent(r.nama)}`}>
                      {r.nama}
                    </Link>
                  </td>
                  <td className="nowrap">{r.posisi || <span className="muted-small">-</span>}</td>
                  <td className="num strong">{r.total}</td>
                  {AKTIVITAS_STATUSES.map((s) => (
                    <td key={s} className="num">
                      {cell(r.count[s])}
                    </td>
                  ))}
                  <td className="nowrap">{r.jam || <span className="muted-small">-</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {missing.length > 0 && (
          <div className="aktivitas-missing">
            <span className="muted-small">Belum mengisi ({missing.length}):</span>
            {missing.map((p) => (
              <Link key={p.nama} className="pill tone-warning" href={`/aktivitas/isi?tanggal=${tanggal}&nama=${encodeURIComponent(p.nama)}`} title={`Isi aktivitas ${p.nama}`}>
                {p.nama}
              </Link>
            ))}
          </div>
        )}
        </section>
      ) : inputMode === 'crud' ? (
        <AktivitasCrud
          tanggal={tanggal}
          records={records}
          toolbar={toolbar}
          nama={nama}
          status={status}
          query={q}
          nameOptions={nameOptions}
          defaults={{ nama: defaultNama, posisi: posisiOf(defaultNama), status: 'Done' }}
        />
      ) : (
      <section className="table-card">
        {toolbar}
        <div className="table-toolbar sheet-toolbar">
          <span>
            <strong>Aktivitas · {formatDate(tanggal)}</strong>
            {nama !== 'all' && ` · ${nama}`} · langsung ketik di tabel, tersimpan otomatis
          </span>
          <span className={`sheet-sync ${errors ? 'is-error' : unsaved ? 'is-saving' : ''}`} role="status">
            {errors ? (
              <>
                <AlertCircle size={14} /> {errors} baris perlu dicek
              </>
            ) : unsaved ? (
              <>
                <Loader2 size={14} className="spin" /> Menyimpan...
              </>
            ) : (
              <>
                <Check size={14} /> Semua tersimpan
              </>
            )}
          </span>
          <InputModeToggle />
          {nama !== 'all' && (
            <button type="button" className="link" onClick={() => setNama('all')}>
              Tampilkan semua orang
            </button>
          )}
        </div>
        <div className="table-wrapper">
          <table className="sheet-grid">
            <thead>
              <tr>
                <th className="col-no">#</th>
                {COLUMNS.map((c) => (
                  <th key={c.key} className={c.className}>
                    {c.label}
                  </th>
                ))}
                <th className="col-aksi" aria-label="Aksi" />
              </tr>
            </thead>
            <tbody ref={gridRef}>
              {visible.map((row, rowIdx) => {
                const blank = isBlank(row);
                const sameAbove = rowIdx > 0 && visible[rowIdx - 1].nama === row.nama && !!row.nama;
                const link = splitLinks(row.remarks).find((p) => p.href)?.href;
                return (
                  <tr key={row.key} className={[blank ? 'is-blank' : '', row.state === 'error' ? 'is-error' : ''].filter(Boolean).join(' ') || undefined}>
                    <td className="col-no">
                      {row.state === 'saving' ? (
                        <Loader2 size={13} className="spin" aria-label="Menyimpan" />
                      ) : row.error ? (
                        <span title={row.error} className="sheet-err">
                          <AlertCircle size={14} aria-label={row.error} />
                        </span>
                      ) : row.state === 'dirty' ? (
                        <span className="sheet-dot" title="Belum tersimpan" />
                      ) : (
                        <span title={row.by ? `Terakhir diubah ${row.by} ${row.at.slice(0, 16)}` : undefined}>{blank ? '' : rowIdx + 1}</span>
                      )}
                    </td>
                    {COLUMNS.map((c, colIdx) => {
                      const common = {
                        'data-cell': `${rowIdx}-${colIdx}`,
                        'aria-label': `${c.label} baris ${rowIdx + 1}`,
                        onFocus: () => {
                          focusValue.current = row[c.key];
                        },
                        onBlur: () => void save(row.key),
                        onKeyDown: (e: KeyboardEvent<HTMLElement>) => onKeyDown(e, rowIdx, colIdx, row.key, c.key),
                        onPaste: (e: ClipboardEvent<HTMLElement>) => onPaste(e, rowIdx, colIdx),
                      };
                      if (c.key === 'status')
                        return (
                          <td key={c.key} className={c.className}>
                            <select
                              {...common}
                              className={`sheet-cell sheet-status tone-${AKTIVITAS_TONE[row.status]}`}
                              value={row.status}
                              onChange={(e) => {
                                edit(row.key, 'status', e.currentTarget.value);
                                if (!blank) void save(row.key);
                              }}
                            >
                              {AKTIVITAS_STATUSES.map((s) => (
                                <option key={s} value={s}>
                                  {s}
                                </option>
                              ))}
                            </select>
                          </td>
                        );
                      const props = {
                        ...common,
                        className: `sheet-cell${(c.key === 'nama' || c.key === 'posisi') && sameAbove ? ' same-above' : ''}`,
                        value: row[c.key],
                        placeholder:
                          c.key === 'nama' && blank && !row.nama ? defaultNama || 'NAMA' : blank || c.key === 'mulai' || c.key === 'selesai' ? c.placeholder : undefined,
                        onChange: (e: { currentTarget: { value: string } }) =>
                          edit(row.key, c.key, c.key === 'nama' || c.key === 'posisi' ? e.currentTarget.value.toUpperCase() : e.currentTarget.value),
                        autoComplete: 'off',
                        spellCheck: false,
                      };
                      return (
                        <td key={c.key} className={c.className}>
                          {TEXTAREA_COLS.includes(c.key) ? (
                            <textarea {...props} rows={1} maxLength={c.key === 'remarks' ? 1000 : 500} />
                          ) : (
                            <input
                              {...props}
                              list={c.key === 'nama' ? 'aktivitas-nama' : c.key === 'posisi' ? 'aktivitas-posisi' : undefined}
                              maxLength={c.key === 'nama' ? 100 : c.key === 'posisi' ? 50 : 5}
                              inputMode={c.key === 'mulai' || c.key === 'selesai' ? 'decimal' : undefined}
                            />
                          )}
                          {c.key === 'remarks' && link && (
                            <a className="sheet-link" href={link} target="_blank" rel="noreferrer" title={link} tabIndex={-1}>
                              <ExternalLink size={13} />
                            </a>
                          )}
                        </td>
                      );
                    })}
                    <td className="col-aksi">
                      {!blank && (
                        <button type="button" className="icon-link danger" title="Hapus baris" aria-label={`Hapus baris ${rowIdx + 1}`} tabIndex={-1} onClick={() => void remove(row)}>
                          <Trash2 size={14} />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {rows.some((r) => r.error) && (
          <div className="sheet-errors">
            {visible
              .map((r, i) => ({ r, i }))
              .filter(({ r }) => r.error)
              .map(({ r, i }) => (
                <div key={r.key} className="form-msg error">
                  Baris {i + 1}: {r.error}
                </div>
              ))}
          </div>
        )}
        <p className="sheet-help muted-small">
          Ketik langsung di sel. Baris tersimpan otomatis begitu Nama & Aktivitas terisi. <kbd>Enter</kbd> / <kbd>↓</kbd> pindah ke bawah, <kbd>Tab</kbd> ke
          kanan, <kbd>Esc</kbd> batalkan isian sel. Jam boleh ditulis 08.00, 8:00, atau 0800. Bisa juga copy beberapa baris dari Google Sheet / Excel lalu
          tempel (Ctrl+V) di sel Nama.
        </p>
        <datalist id="aktivitas-nama">
          {nameOptions.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
        <datalist id="aktivitas-posisi">
          {POSISI_SUGGESTIONS.map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>
      </section>
      )}

      <Modal open={importOpen} onClose={() => setImportOpen(false)} title="Impor dari Google Sheet">
        {importOpen && <ImportAktivitasForm tanggal={tanggal} />}
      </Modal>
    </>
  );
}

function ImportAktivitasForm({ tanggal }: { tanggal: string }) {
  const [state, action] = useActionState(importAktivitasSheet, undefined);
  return (
    <form action={action} className="auth-form" key={state?.ok}>
      <label className="field">
        <span>Tanggal data</span>
        <input className="input-text" type="date" name="tanggal" defaultValue={tanggal} required />
      </label>
      <label className="field">
        <span>Tempel data dari Google Sheet</span>
        <textarea className="input-text promo-import" name="data" rows={8} required placeholder={'AYU\tKOOR CRM\tEvaluasi capaian\tDaily\t09.00\t10.00\t...'} />
      </label>
      <p className="muted-small">
        Buka tab tanggal yang mau dipindah, blok kolom NAME sampai FEEDBACK (boleh termasuk baris judul), lalu Ctrl+C dan tempel di sini.
        Nama & posisi yang kosong ikut baris di atasnya. Baris tanpa aktivitas dilewati. Aktivitas orang yang sama di tanggal itu akan
        diganti dengan hasil impor (impor ulang tidak dobel).
      </p>
      <FormMessage state={state} />
      <SubmitButton pending="Mengimpor...">Impor</SubmitButton>
    </form>
  );
}

// ================= Mode Form (Tambah / Edit / Hapus) =================

/** Aktivitas satu tanggal mode Form: tabel baca saja + form popup dari kolom yang sama, disimpan dengan server action yang sama. */
function AktivitasCrud({
  tanggal,
  records,
  toolbar,
  nama,
  status,
  query,
  nameOptions,
  defaults,
}: {
  tanggal: string;
  records: AktivitasRecord[];
  toolbar: React.ReactNode;
  nama: string;
  status: Filter<AktivitasStatus>;
  query: string;
  nameOptions: string[];
  defaults: { nama: string; posisi: string; status: AktivitasStatus };
}) {
  const sheetRecords = records.map((r) => {
    const row = fromRecord(r);
    const values: SheetValues = {};
    for (const c of COLUMNS) values[c.key] = row[c.key];
    return { id: r.id, values, note: r.by ? `Diubah ${r.by} ${r.at.slice(0, 16)}` : undefined };
  });
  const columns: SheetColumn[] = COLUMNS.map((c): SheetColumn => {
    const width = c.key === 'aktivitas' ? 280 : c.key === 'remarks' ? 220 : c.key === 'feedback' ? 180 : c.key === 'mulai' || c.key === 'selesai' ? 72 : 120;
    if (c.key === 'status') return { key: c.key, label: c.label, width, kind: 'select', options: AKTIVITAS_STATUSES.map((x) => ({ value: x, label: x })) };
    if (TEXT_AREA.includes(c.key)) return { key: c.key, label: c.label, width, kind: 'area', max: c.key === 'remarks' ? 1000 : 500 };
    return {
      key: c.key,
      label: c.label,
      width,
      kind: 'text',
      sticky: c.key === 'nama',
      bold: c.key === 'nama',
      upper: c.key === 'nama' || c.key === 'posisi',
      list: c.key === 'nama' ? nameOptions : c.key === 'posisi' ? POSISI_SUGGESTIONS : undefined,
      placeholder: c.placeholder,
      max: c.key === 'nama' ? 100 : c.key === 'posisi' ? 50 : 5,
    };
  });
  return (
    <SheetGrid
      name="aktivitas-form"
      mode="crud"
      itemLabel="aktivitas"
      toolbar={toolbar}
      records={sheetRecords}
      columns={columns}
      defaults={{ nama: defaults.nama, posisi: defaults.posisi, aktivitas: '', status: defaults.status, mulai: '', selesai: '', remarks: '', feedback: '' }}
      required={['nama', 'aktivitas']}
      filter={(v) =>
        (nama === 'all' || v.nama === nama) && (status === 'all' || v.status === status) && (!query || `${v.aktivitas} ${v.remarks} ${v.feedback}`.toLowerCase().includes(query))
      }
      save={async (id, v) => {
        const mulai = v.mulai.trim() ? parseTime(v.mulai) : '';
        const selesai = v.selesai.trim() ? parseTime(v.selesai) : '';
        if ((v.mulai.trim() && !mulai) || (v.selesai.trim() && !selesai)) return { error: 'Format jam tidak valid, contoh 08.00 atau 13.30.' };
        const r = await saveAktivitasRow({ id, token: v.__token, tanggal, nama: v.nama, posisi: v.posisi, aktivitas: v.aktivitas, status: v.status, mulai, selesai, remarks: v.remarks, feedback: v.feedback });
        return r.error ? r : { id: r.id, values: { nama: v.nama.trim().toUpperCase(), posisi: v.posisi.trim().toUpperCase(), mulai: dotTime(mulai), selesai: dotTime(selesai) } };
      }}
      remove={deleteAktivitasRow}
      deleteLabel={(v) => `aktivitas ${v.nama}: ${v.aktivitas.slice(0, 40)}`}
      title={
        <>
          <strong>Aktivitas · {formatDate(tanggal)}</strong>
          {nama !== 'all' && ` · ${nama}`}
        </>
      }
      help="Jam boleh ditulis 08.00, 8:00, atau 0800."
    />
  );
}
