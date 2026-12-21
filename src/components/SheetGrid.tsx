'use client';

import { useEffect, useRef, useState } from 'react';
import { stableKeys } from '@/lib/rowKeys';
import { useUndo } from '@/lib/useUndo';
import { newSaveToken, SAVE_FAILED, withRetry } from '@/lib/retry';
import type { ClipboardEvent, FocusEvent, KeyboardEvent } from 'react';
import { AlertCircle, Check, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { parseMoney, parseSheetDate, splitSheetLine } from '@/lib/promoForm';
import { formatDate, formatNumber } from '@/utils/formatters';
import { InputModeToggle, useInputMode } from './InputMode';
import { Modal } from './Modal';

/**
 * Tabel isian seperti spreadsheet yang dipakai bersama oleh halaman-halaman input (pola sama dengan Daily Activity):
 * ketik langsung di sel, tersimpan otomatis per baris saat sel ditinggalkan, baris kosong di bawah untuk data baru,
 * Enter / panah pindah baris, Esc batal, dan tempel beberapa baris sekaligus dari Google Sheet / Excel.
 * Semua isian disimpan sebagai teks seperti yang tampil; halaman yang memakai mengubahnya ke data asli saat menyimpan.
 *
 * Mode Form (pengaturan Akun Saya / default admin / tombol cepat di tabel): tabel hanya dibaca, data ditambah / diubah lewat
 * form popup yang dibuat dari kolom yang sama dan disimpan dengan fungsi `save` yang sama.
 */

export type SheetValues = Record<string, string>;

export interface SheetColumn {
  key: string;
  label: string;
  width: number; // px
  kind: 'text' | 'area' | 'num' | 'select' | 'check' | 'calc' | 'date' | 'multi';
  options?: readonly { value: string; label: string }[]; // select / multi (isian multi = nilai dipisah koma)
  list?: readonly string[]; // saran isian (datalist) untuk text
  placeholder?: string; // tampil di baris kosong
  max?: number;
  upper?: boolean; // huruf besar otomatis
  decimal?: boolean; // num: boleh desimal (mis. persen), tidak diberi pemisah ribuan
  sticky?: boolean; // tetap terlihat saat digeser ke samping (kolom paling kiri saja)
  bold?: boolean;
  title?: string; // keterangan di judul kolom
  calc?: (v: SheetValues) => React.ReactNode; // kolom hitungan (baca saja)
  disabled?: (v: SheetValues) => boolean;
  paste?: (raw: string) => string; // ubah isian tempelan, mis. tanggal / produk
  emptyText?: string; // teks tampilan bila sel kosong (mode Form), mis. "Semua orang"
}

export interface SheetRecord {
  id: number;
  values: SheetValues;
  note?: string; // keterangan di nomor baris, mis. terakhir diubah oleh
}

export type SheetSaveResult = { id?: number; error?: string; values?: SheetValues };

type RowState = 'idle' | 'dirty' | 'saving' | 'error';

interface Row {
  key: string;
  id: number | null;
  values: SheetValues;
  base: SheetValues; // isian awal baris kosong (default), untuk mengenali baris yang belum diisi
  note: string;
  state: RowState;
  error: string;
}

let keySeq = 0;
const newKey = () => `s${Date.now().toString(36)}${(keySeq++).toString(36)}`;
const same = (a: SheetValues, b: SheetValues, keys: string[]) => keys.every((k) => (a[k] ?? '') === (b[k] ?? ''));
const CHECK_TRUE = /^(1|ya|y|yes|true|v|x|✓|✔|sudah|done)$/i;

function formatNum(col: SheetColumn, raw: string): string {
  if (col.decimal) return raw.replace(/[^\d.,-]/g, '');
  return raw.trim() === '' ? '' : formatNumber(parseMoney(raw));
}

/** Teks tampilan satu sel (mode Form / baca saja). */
function displayValue(col: SheetColumn, v: SheetValues): React.ReactNode {
  const x = v[col.key] ?? '';
  if (!x && col.emptyText && col.kind !== 'calc') return <span className="muted-small">{col.emptyText}</span>;
  switch (col.kind) {
    case 'calc':
      return col.calc?.(v);
    case 'select':
      return col.options?.find((o) => o.value === x)?.label ?? x;
    case 'check':
      return x === '1' ? '✓' : '';
    case 'date':
      return x ? formatDate(x) : '';
    case 'multi':
      return multiOf(x)
        .map((val) => col.options?.find((o) => o.value === val)?.label ?? val)
        .join(', ');
    default:
      return x;
  }
}

/** Kolom yang boleh dibungkus di tampilan baca (teks panjang); tanggal, angka, pilihan, dll. tetap satu baris. */
const isWrapping = (c: SheetColumn) => c.kind === 'area' || c.kind === 'multi' || c.kind === 'select' || (c.kind === 'text' && (c.max ?? 0) > 60);

const multiOf = (x: string) => x.split(',').map((t) => t.trim()).filter(Boolean);
/** Nyalakan / matikan satu pilihan di isian multi, urut sesuai daftar pilihan. */
const toggleMulti = (col: SheetColumn, current: string, value: string) => {
  const on = new Set(multiOf(current));
  if (on.has(value)) on.delete(value);
  else on.add(value);
  return (col.options ?? []).map((o) => o.value).filter((o) => on.has(o)).join(',');
};

/** Isian tempelan untuk satu kolom. */
function pasteValue(col: SheetColumn, raw: string, current: string): string {
  const v = raw.trim();
  if (col.paste) return col.paste(v);
  if (col.kind === 'num') return formatNum(col, v);
  if (col.kind === 'check') return CHECK_TRUE.test(v) ? '1' : '';
  if (col.kind === 'date') return parseSheetDate(v) ?? current;
  if (col.kind === 'multi') {
    const low = v.toLowerCase();
    return (col.options ?? []).filter((o) => low.includes(o.label.toLowerCase()) || low.includes(o.value.toLowerCase())).map((o) => o.value).join(',');
  }
  if (col.kind === 'select') {
    const low = v.toLowerCase();
    const opt =
      col.options?.find((o) => o.value.toLowerCase() === low || o.label.toLowerCase() === low) ??
      col.options?.find((o) => low && (o.label.toLowerCase().startsWith(low) || low.startsWith(o.label.toLowerCase())));
    return opt ? opt.value : current;
  }
  const text = col.max ? v.slice(0, col.max) : v;
  return col.upper ? text.toUpperCase() : text;
}

export function SheetGrid({
  name,
  records,
  columns,
  defaults,
  required,
  save,
  remove,
  deleteLabel,
  filter,
  title,
  toolbar,
  help,
  footer,
  readOnly = false,
  blankRows = 3,
  mode,
  rowActions,
  itemLabel = 'data',
}: {
  name: string; // dipakai untuk id datalist
  records: SheetRecord[];
  columns: SheetColumn[];
  defaults: SheetValues;
  required: string[]; // kolom yang harus terisi sebelum baris baru disimpan
  save: (id: number | null, values: SheetValues) => Promise<SheetSaveResult>;
  remove?: (id: number) => Promise<void>;
  deleteLabel?: (v: SheetValues) => string;
  filter?: (v: SheetValues) => boolean;
  title: React.ReactNode;
  toolbar?: React.ReactNode;
  help?: React.ReactNode;
  footer?: (rows: SheetValues[]) => Record<string, React.ReactNode>;
  readOnly?: boolean;
  blankRows?: number;
  mode?: 'excel' | 'crud'; // paksa satu mode; biasanya mengikuti pilihan user (Excel / Form)
  rowActions?: (id: number, v: SheetValues) => React.ReactNode; // tombol tambahan per baris, mis. buka detail
  itemLabel?: string; // nama satu baris di form, mis. "blast", "respon"
}) {
  const inputMode = useInputMode();
  const crud = !readOnly && (mode ?? inputMode.mode) === 'crud';
  const allowAdd = blankRows > 0;
  const keys = columns.filter((c) => c.kind !== 'calc').map((c) => c.key);
  const isBlank = (r: Row) => !r.id && same(r.values, r.base, keys);
  const blankRow = (d: SheetValues): Row => ({ key: newKey(), id: null, values: { ...d }, base: { ...d }, note: '', state: 'idle', error: '' });
  const fromRecord = (r: SheetRecord, key = `id${r.id}`): Row => ({ key, id: r.id, values: r.values, base: r.values, note: r.note ?? '', state: 'idle', error: '' });
  const withBlanks = (list: Row[]): Row[] => {
    if (readOnly) return list;
    let trailing = 0;
    for (let i = list.length - 1; i >= 0 && isBlank(list[i]); i--) trailing++;
    return trailing >= blankRows ? list : [...list, ...Array.from({ length: blankRows - trailing }, () => blankRow(defaults))];
  };

  const [rows, setRowsState] = useState<Row[]>(() => stableKeys(withBlanks(records.map((r) => fromRecord(r))), 's'));
  const rowsRef = useRef(rows);
  const setRows = (next: Row[]) => {
    rowsRef.current = withBlanks(next);
    setRowsState(rowsRef.current);
  };
  const patch = (key: string, p: Partial<Row>) => setRows(rowsRef.current.map((r) => (r.key === key ? { ...r, ...p } : r)));
  const inflight = useRef(new Set<string>());
  const again = useRef(new Set<string>());
  const deleted = useRef(new Set<number>());
  // Tiket baris baru (anti dobel saat simpan diulang otomatis), per baris sampai baris itu punya id.
  const tokens = useRef(new Map<string, string>());
  const tokenFor = (key: string) => {
    let t = tokens.current.get(key);
    if (!t) tokens.current.set(key, (t = newSaveToken()));
    return t;
  };
  const gridRef = useRef<HTMLTableSectionElement>(null);
  const focusValue = useRef('');

  // Data terbaru dari server: baris yang sedang tidak diedit ikut diperbarui, data baru dari orang lain ikut masuk.
  useEffect(() => {
    const server = new Map(records.map((r) => [r.id, r]));
    const local = new Set<number>();
    const merged: Row[] = [];
    for (const row of rowsRef.current) {
      if (row.id === null) {
        merged.push(row);
        continue;
      }
      local.add(row.id);
      const rec = server.get(row.id);
      if (row.state !== 'idle') merged.push(row);
      else if (rec) merged.push(fromRecord(rec, row.key));
    }
    const added = records.filter((r) => !local.has(r.id) && !deleted.current.has(r.id)).map((r) => fromRecord(r));
    if (added.length) {
      const firstBlank = merged.findIndex((r) => r.id === null && isBlank(r));
      merged.splice(firstBlank === -1 ? merged.length : firstBlank, 0, ...added);
    }
    setRows(merged);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [records]);

  // Default baris baru berubah (mis. filter produk / CS diganti): baris kosong ikut default baru.
  const defaultsKey = JSON.stringify(defaults);
  useEffect(() => {
    setRows(rowsRef.current.map((r) => (isBlank(r) ? { ...r, values: { ...defaults }, base: { ...defaults } } : r)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultsKey]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (rowsRef.current.some((r) => r.state === 'dirty' || r.state === 'saving')) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  function edit(key: string, changes: SheetValues) {
    const row = rowsRef.current.find((r) => r.key === key);
    if (!row) return;
    const next: Row = { ...row, values: { ...row.values, ...changes }, state: 'dirty', error: '' };
    if (isBlank(next)) next.state = 'idle';
    history.record(key, row.values, next.values);
    patch(key, next);
  }

  async function saveRow(key: string) {
    const row = rowsRef.current.find((r) => r.key === key);
    if (!row || row.state !== 'dirty' || isBlank(row)) return;
    if (inflight.current.has(key)) {
      again.current.add(key);
      return;
    }
    if (!row.id) {
      const missing = columns.filter((c) => required.includes(c.key) && !(row.values[c.key] ?? '').trim());
      if (missing.length) {
        // Baris baru belum lengkap: tunggu sampai kolom wajib terisi (bukan error, hanya pengingat).
        patch(key, { error: `Isi ${missing.map((c) => c.label).join(' & ')} supaya baris ini tersimpan.` });
        return;
      }
    }
    const sent = row.values;
    inflight.current.add(key);
    patch(key, { state: 'saving', error: '' });
    let result: SheetSaveResult;
    const payload = row.id ? sent : { ...sent, __token: tokenFor(key) };
    try {
      result = await withRetry(() => save(row.id, payload));
    } catch {
      result = { error: SAVE_FAILED };
    }
    inflight.current.delete(key);
    if (result.id) tokens.current.delete(key);
    const now = rowsRef.current.find((r) => r.key === key);
    if (!now) return; // baris sudah dihapus
    const changed = !same(now.values, sent, keys);
    if (result.error) patch(key, { state: changed ? 'dirty' : 'error', error: result.error });
    else {
      const values = !changed && result.values ? { ...now.values, ...result.values } : now.values;
      patch(key, { id: result.id ?? now.id, values, base: values, state: changed ? 'dirty' : 'idle', error: '' });
    }
    if (again.current.delete(key) || changed) void saveRow(key);
  }

  async function removeRow(row: Row, ask = true) {
    if (row.id && ask && !confirm(`Hapus ${deleteLabel ? deleteLabel(row.values) : 'baris ini'}?`)) return;
    setRows(rowsRef.current.filter((r) => r.key !== row.key));
    if (row.id && remove) {
      deleted.current.add(row.id);
      try {
        await remove(row.id);
      } catch {
        alert('Gagal menghapus. Muat ulang halaman lalu coba lagi.');
      }
    }
  }

  // Ctrl+Z / Ctrl+Y: kembalikan isian baris lalu simpan (baris baru yang jadi kosong lagi dihapus).
  const history = useUndo(gridRef, (key, vals) => {
    edit(key, vals as SheetValues);
    const now = rowsRef.current.find((r) => r.key === key);
    if (!now) return;
    if (now.id && remove && same(now.values, defaults, keys)) void removeRow(now, false);
    else void saveRow(key);
  });

  // ----- mode Form: tambah / ubah lewat popup -----
  const [form, setForm] = useState<{ key: string | null; values: SheetValues; error: string; saving: boolean; token: string } | null>(null);
  const openForm = (row: Row | null) =>
    setForm({ key: row?.key ?? null, values: { ...(row ? row.values : defaults) }, error: '', saving: false, token: newSaveToken() });
  const formSet = (k: string, v: string) => setForm((f) => (f ? { ...f, values: { ...f.values, [k]: v }, error: '' } : f));

  async function submitForm(addAnother: boolean) {
    if (!form || form.saving) return;
    const missing = columns.filter((c) => required.includes(c.key) && !(form.values[c.key] ?? '').trim());
    if (missing.length) {
      setForm({ ...form, error: `Isi ${missing.map((c) => c.label).join(' & ')} dulu.` });
      return;
    }
    const row = form.key ? rowsRef.current.find((r) => r.key === form.key) : undefined;
    setForm({ ...form, saving: true, error: '' });
    let result: SheetSaveResult;
    const id = row?.id ?? null;
    const payload = id ? form.values : { ...form.values, __token: form.token };
    try {
      result = await withRetry(() => save(id, payload));
    } catch {
      result = { error: SAVE_FAILED };
    }
    if (result.error) {
      const error = result.error;
      setForm((f) => (f ? { ...f, saving: false, error } : f));
      return;
    }
    const values = { ...form.values, ...result.values };
    if (row) patch(row.key, { values, base: values, state: 'idle', error: '' });
    else {
      const added: Row = { key: newKey(), id: result.id ?? null, values, base: values, note: '', state: 'idle', error: '' };
      const list = rowsRef.current;
      const firstBlank = list.findIndex((r) => r.id === null && isBlank(r));
      setRows(firstBlank === -1 ? [...list, added] : [...list.slice(0, firstBlank), added, ...list.slice(firstBlank)]);
    }
    setForm(addAnother ? { key: null, values: { ...defaults }, error: '', saving: false, token: newSaveToken() } : null);
  }

  // ----- tampilan -----
  // Baris yang sedang diedit / belum tersimpan tetap tampil walau tidak cocok filter, supaya tidak hilang saat diketik.
  // Mode Form: hanya data yang sudah tersimpan.
  const visible = crud
    ? rows.filter((r) => r.id !== null && (!filter || filter(r.values)))
    : rows.filter((r) => r.id === null || r.state !== 'idle' || !filter || filter(r.values));
  const shownSaved = visible.filter((r) => r.id !== null).map((r) => r.values);
  const unsaved = rows.filter((r) => r.state === 'dirty' || r.state === 'saving').length;
  const errors = rows.filter((r) => r.state === 'error').length;
  const actionW = readOnly ? 0 : (crud ? 76 : 38) + (rowActions ? 32 : 0);
  const total = 40 + columns.reduce((n, c) => n + c.width, 0) + actionW;
  const stickyLeft: Record<string, number> = {};
  if (!crud) {
    let left = 40;
    for (const c of columns) {
      if (!c.sticky) break;
      stickyLeft[c.key] = left;
      left += c.width;
    }
  }
  const lastSticky = Object.keys(stickyLeft).pop();
  const foot = footer?.(shownSaved);

  const focusCell = (rowIdx: number, colIdx: number) => {
    const el = gridRef.current?.querySelector<HTMLElement>(`[data-cell="${rowIdx}-${colIdx}"]`);
    el?.focus();
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) el.select();
  };

  function onCellFocus(e: FocusEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) {
    focusValue.current = e.currentTarget.value;
  }

  function onCellBlur(e: FocusEvent<HTMLElement>) {
    const key = e.currentTarget.dataset.row;
    if (key) void saveRow(key);
  }

  function onCellKeyDown(e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) {
    const el = e.currentTarget;
    const [rowIdx, colIdx] = (el.dataset.cell ?? '').split('-').map(Number);
    const key = el.dataset.row ?? '';
    const isSelect = el instanceof HTMLSelectElement;
    const isCheck = el instanceof HTMLInputElement && el.type === 'checkbox';
    if (e.key === 'Enter' && !e.shiftKey && !e.altKey && !isSelect && !isCheck) {
      e.preventDefault();
      void saveRow(key);
      focusCell(rowIdx + 1, colIdx);
    } else if (e.key === 'ArrowDown' && !isSelect) {
      e.preventDefault();
      focusCell(rowIdx + 1, colIdx);
    } else if (e.key === 'ArrowUp' && !isSelect) {
      e.preventDefault();
      focusCell(rowIdx - 1, colIdx);
    } else if (e.key === 'Escape' && !isSelect && !isCheck) {
      edit(key, { [columns[colIdx].key]: focusValue.current });
      el.blur();
    }
  }

  /** Tempel beberapa sel sekaligus (copy dari Google Sheet / Excel): diisi mulai dari sel ini ke kanan & ke bawah. */
  function onCellPaste(e: ClipboardEvent<HTMLInputElement | HTMLTextAreaElement>) {
    const text = e.clipboardData.getData('text/plain');
    if (!text.includes('\t') && !text.includes('\n')) return; // satu sel: tempel biasa
    e.preventDefault();
    const [rowIdx, colIdx] = (e.currentTarget.dataset.cell ?? '').split('-').map(Number);
    const targetKeys = visible.map((r) => r.key);
    let work = [...rowsRef.current];
    const touched: string[] = [];
    let lineNo = 0;
    for (const line of text.replace(/\r?\n$/, '').split(/\r?\n/)) {
      const cells = splitSheetLine(line).map((x) => x.trim());
      if (!cells.some(Boolean)) continue;
      // Baris judul dari sheet (isinya nama kolom) dilewati.
      if (cells.some((v, j) => v && columns[colIdx + j] && v.toLowerCase() === columns[colIdx + j].label.toLowerCase())) continue;
      const key = targetKeys[rowIdx + lineNo];
      let current = key ? work.find((r) => r.key === key) : undefined;
      if (!current) {
        current = blankRow(defaults);
        work.push(current);
      }
      const values = { ...current.values };
      cells.forEach((value, j) => {
        const col = columns[colIdx + j];
        if (col && col.kind !== 'calc') values[col.key] = pasteValue(col, value, values[col.key] ?? '');
      });
      const next: Row = { ...current, values, state: 'dirty', error: '' };
      history.record(next.key, current.values, values); // satu tempel = satu langkah Ctrl+Z
      work = work.map((r) => (r.key === next.key ? next : r));
      touched.push(next.key);
      lineNo++;
    }
    setRows(work);
    for (const k of touched) void saveRow(k);
  }

  return (
    <section className="table-card">
      {toolbar}
      <div className="table-toolbar sheet-toolbar">
        <span>{title}</span>
        {!readOnly && !crud && (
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
        )}
        {!readOnly && (
          <span className="sheet-actions">
            {crud && allowAdd && (
              <button type="button" className="btn-primary-gradient btn-sm-pad" onClick={() => openForm(null)}>
                <Plus size={15} /> Tambah {itemLabel}
              </button>
            )}
            <InputModeToggle />
          </span>
        )}
      </div>
      <div className="table-wrapper sheet-scroll">
        <table className={`sheet-grid sg-grid${crud ? ' sg-auto' : ''}`} style={crud ? undefined : { minWidth: total }}>
          {!crud && (
            <colgroup>
              <col style={{ width: 40 }} />
              {columns.map((c) => (
                <col key={c.key} style={{ width: c.width }} />
              ))}
              {!readOnly && <col style={{ width: actionW }} />}
            </colgroup>
          )}
          <thead>
            <tr>
              <th className="col-no sg-sticky" style={{ left: 0 }}>
                #
              </th>
              {columns.map((c) => (
                <th
                  key={c.key}
                  className={[c.kind === 'num' || c.kind === 'calc' ? 'th-num' : '', c.kind === 'check' ? 'th-center' : '', c.key in stickyLeft ? 'sg-sticky' : '', c.key === lastSticky ? 'sg-edge' : '']
                    .filter(Boolean)
                    .join(' ') || undefined}
                  style={c.key in stickyLeft ? { left: stickyLeft[c.key] } : undefined}
                  title={c.title ?? c.label}
                >
                  {c.label}
                </th>
              ))}
              {!readOnly && <th className="col-aksi" aria-label="Aksi" />}
            </tr>
          </thead>
          <tbody ref={gridRef}>
            {visible.length === 0 && (
              <tr>
                <td colSpan={columns.length + 2} className="empty">
                  Belum ada data.
                </td>
              </tr>
            )}
            {visible.map((row, rowIdx) => {
              const blank = isBlank(row);
              return (
                <tr
                  key={row.key}
                  className={[blank ? 'is-blank' : '', row.state === 'error' ? 'is-error' : '', crud ? 'sg-crud-row' : ''].filter(Boolean).join(' ') || undefined}
                  onDoubleClick={crud ? () => openForm(row) : undefined}
                  title={crud ? 'Klik dua kali untuk mengubah' : undefined}
                >
                  <td className="col-no sg-sticky" style={{ left: 0 }}>
                    {row.state === 'saving' ? (
                      <Loader2 size={13} className="spin" aria-label="Menyimpan" />
                    ) : row.error ? (
                      <span title={row.error} className="sheet-err">
                        <AlertCircle size={14} aria-label={row.error} />
                      </span>
                    ) : row.state === 'dirty' ? (
                      <span className="sheet-dot" title="Belum tersimpan" />
                    ) : (
                      <span title={row.note || undefined}>{blank ? '' : rowIdx + 1}</span>
                    )}
                  </td>
                  {columns.map((c, colIdx) => {
                    const cls = [c.key in stickyLeft ? 'sg-sticky' : '', c.key === lastSticky ? 'sg-edge' : '', c.kind === 'calc' ? 'sheet-ro num' : '', c.kind === 'check' ? 'sg-check' : '']
                      .filter(Boolean)
                      .join(' ') || undefined;
                    const style = c.key in stickyLeft ? { left: stickyLeft[c.key] } : undefined;
                    const value = row.values[c.key] ?? '';
                    const disabled = readOnly || (c.disabled?.(row.values) ?? false);
                    const label = `${c.label} baris ${rowIdx + 1}`;
                    if (crud && c.kind !== 'calc')
                      return (
                        <td
                          key={c.key}
                          className={[cls, 'sg-view', c.kind === 'num' ? 'num' : '', isWrapping(c) ? '' : 'nowrap'].filter(Boolean).join(' ')}
                          style={style}
                        >
                          {displayValue(c, row.values)}
                        </td>
                      );
                    if (c.kind === 'date')
                      return (
                        <td key={c.key} className={cls} style={style}>
                          <input
                            type="date"
                            className={`sheet-cell${c.bold ? ' strong' : ''}`}
                            data-cell={`${rowIdx}-${colIdx}`}
                            data-row={row.key}
                            aria-label={label}
                            value={value}
                            disabled={disabled}
                            onFocus={onCellFocus}
                            onBlur={onCellBlur}
                            onKeyDown={onCellKeyDown}
                            onChange={(e) => edit(row.key, { [c.key]: e.currentTarget.value })}
                          />
                        </td>
                      );
                    if (c.kind === 'multi')
                      return (
                        <td key={c.key} className={cls} style={style}>
                          <div className="vc-chips">
                            {c.options?.map((o, i) => {
                              const on = multiOf(value).includes(o.value);
                              return (
                                <button
                                  key={o.value}
                                  type="button"
                                  className={`vc-chip${on ? ' on' : ''}`}
                                  aria-pressed={on}
                                  title={o.label}
                                  disabled={disabled}
                                  data-cell={i === 0 ? `${rowIdx}-${colIdx}` : undefined}
                                  onClick={() => {
                                    edit(row.key, { [c.key]: toggleMulti(c, value, o.value) });
                                    if (!blank) void saveRow(row.key);
                                  }}
                                >
                                  {o.label}
                                </button>
                              );
                            })}
                          </div>
                        </td>
                      );
                    if (c.kind === 'calc')
                      return (
                        <td key={c.key} className={cls} style={style}>
                          {blank ? '' : c.calc?.(row.values)}
                        </td>
                      );
                    if (c.kind === 'check')
                      return (
                        <td key={c.key} className={cls} style={style}>
                          <input
                            type="checkbox"
                            data-cell={`${rowIdx}-${colIdx}`}
                            data-row={row.key}
                            aria-label={label}
                            checked={value === '1'}
                            disabled={disabled}
                            onKeyDown={onCellKeyDown}
                            onChange={(e) => {
                              edit(row.key, { [c.key]: e.currentTarget.checked ? '1' : '' });
                              void saveRow(row.key);
                            }}
                          />
                        </td>
                      );
                    if (c.kind === 'select')
                      return (
                        <td key={c.key} className={cls} style={style}>
                          <select
                            className={`sheet-cell${c.bold ? ' strong' : ''}`}
                            data-cell={`${rowIdx}-${colIdx}`}
                            data-row={row.key}
                            aria-label={label}
                            value={value}
                            disabled={disabled}
                            onFocus={onCellFocus}
                            onBlur={onCellBlur}
                            onKeyDown={onCellKeyDown}
                            onChange={(e) => {
                              edit(row.key, { [c.key]: e.currentTarget.value });
                              if (!blank) void saveRow(row.key);
                            }}
                          >
                            {c.options?.map((o) => (
                              <option key={o.value} value={o.value}>
                                {o.label}
                              </option>
                            ))}
                          </select>
                        </td>
                      );
                    const className = `sheet-cell${c.kind === 'num' ? ' num' : ''}${c.bold ? ' strong' : ''}`;
                    const placeholder = blank ? c.placeholder : c.kind === 'num' ? '-' : undefined;
                    const onChange = (e: { currentTarget: { value: string } }) => {
                      const raw = e.currentTarget.value;
                      edit(row.key, { [c.key]: c.kind === 'num' ? formatNum(c, raw) : c.upper ? raw.toUpperCase() : raw });
                    };
                    return (
                      <td key={c.key} className={cls} style={style}>
                        {c.kind === 'area' ? (
                          <textarea
                            className={className}
                            rows={1}
                            data-cell={`${rowIdx}-${colIdx}`}
                            data-row={row.key}
                            aria-label={label}
                            value={value}
                            placeholder={placeholder}
                            maxLength={c.max}
                            disabled={disabled}
                            spellCheck={false}
                            onFocus={onCellFocus}
                            onBlur={onCellBlur}
                            onKeyDown={onCellKeyDown}
                            onPaste={onCellPaste}
                            onChange={onChange}
                          />
                        ) : (
                          <input
                            className={className}
                            data-cell={`${rowIdx}-${colIdx}`}
                            data-row={row.key}
                            aria-label={label}
                            value={value}
                            placeholder={placeholder}
                            maxLength={c.max ?? (c.kind === 'num' ? 15 : undefined)}
                            disabled={disabled}
                            autoComplete="off"
                            spellCheck={false}
                            inputMode={c.kind === 'num' ? (c.decimal ? 'decimal' : 'numeric') : undefined}
                            list={c.list ? `${name}-${c.key}` : undefined}
                            onFocus={onCellFocus}
                            onBlur={onCellBlur}
                            onKeyDown={onCellKeyDown}
                            onPaste={onCellPaste}
                            onChange={onChange}
                          />
                        )}
                      </td>
                    );
                  })}
                  {!readOnly && (
                    <td className="col-aksi sg-actions">
                      {row.id !== null && rowActions?.(row.id, row.values)}
                      {crud && (
                        <button type="button" className="icon-link" title="Ubah" aria-label={`Ubah baris ${rowIdx + 1}`} onClick={() => openForm(row)}>
                          <Pencil size={14} />
                        </button>
                      )}
                      {!blank && remove && (
                        <button type="button" className="icon-link danger" title="Hapus baris" aria-label={`Hapus baris ${rowIdx + 1}`} tabIndex={-1} onClick={() => void removeRow(row)}>
                          <Trash2 size={14} />
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
          {foot && shownSaved.length > 0 && (
            <tfoot>
              <tr>
                <td className="col-no sg-sticky" style={{ left: 0 }} />
                {columns.map((c, i) => (
                  <td
                    key={c.key}
                    className={[c.kind === 'num' || c.kind === 'calc' ? 'num' : '', c.key in stickyLeft ? 'sg-sticky' : '', c.key === lastSticky ? 'sg-edge' : ''].filter(Boolean).join(' ') || undefined}
                    style={c.key in stickyLeft ? { left: stickyLeft[c.key] } : undefined}
                  >
                    {foot[c.key] ?? (i === 0 ? `Total (${shownSaved.length})` : '')}
                  </td>
                ))}
                {!readOnly && <td />}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {rows.some((r) => r.error) && (
        <div className="sheet-errors">
          {visible
            .map((r, i) => ({ r, i }))
            .filter(({ r }) => r.error)
            .map(({ r, i }) => (
              <div key={r.key} className={`form-msg ${r.state === 'error' ? 'error' : 'info'}`}>
                Baris {i + 1}: {r.error}
              </div>
            ))}
        </div>
      )}
      <p className="sheet-help muted-small">
        {readOnly ? (
          help
        ) : crud ? (
          <>
            Mode Form: {allowAdd ? 'klik Tambah untuk data baru, ' : ''}ikon pensil (atau klik dua kali baris) untuk mengubah, ikon tempat sampah untuk
            menghapus.{inputMode.canSwitch ? ' Ganti ke mode Excel lewat tombol di kanan atas tabel.' : ''} {help}
          </>
        ) : (
          <>
            Ketik langsung di sel, tersimpan otomatis. <kbd>Enter</kbd> / <kbd>↓</kbd> pindah ke bawah, <kbd>Tab</kbd> ke kanan, <kbd>Esc</kbd> batalkan
            isian sel. Bisa copy beberapa baris dari Google Sheet / Excel lalu tempel (Ctrl+V) di sel pertama. {help}
          </>
        )}
      </p>
      {columns
        .filter((c) => c.list)
        .map((c) => (
          <datalist key={c.key} id={`${name}-${c.key}`}>
            {c.list!.map((v) => (
              <option key={v} value={v} />
            ))}
          </datalist>
        ))}
      {crud && (
        <Modal open={!!form} onClose={() => setForm(null)} title={form?.key ? `Ubah ${itemLabel}` : `Tambah ${itemLabel}`}>
          {form && (
            <form
              className="auth-form sg-form"
              onSubmit={(e) => {
                e.preventDefault();
                void submitForm(false);
              }}
            >
              <div className="sg-form-grid">
                {columns.map((c) => {
                  const v = form.values[c.key] ?? '';
                  const disabled = c.disabled?.(form.values) ?? false;
                  const wide = c.kind === 'area' || c.kind === 'multi';
                  const req = required.includes(c.key);
                  const head = (
                    <span>
                      {c.label}
                      {req && <em className="sg-req"> *</em>}
                    </span>
                  );
                  if (c.kind === 'calc')
                    return (
                      <div key={c.key} className="field">
                        {head}
                        <div className="sg-form-calc">{c.calc?.(form.values) || '-'}</div>
                      </div>
                    );
                  if (c.kind === 'check')
                    return (
                      <label key={c.key} className="check-field sg-form-check">
                        <input type="checkbox" checked={v === '1'} disabled={disabled} onChange={(e) => formSet(c.key, e.currentTarget.checked ? '1' : '')} />
                        <span>{c.title ?? c.label}</span>
                      </label>
                    );
                  if (c.kind === 'multi')
                    return (
                      <div key={c.key} className="field span-2">
                        {head}
                        <div className="chip-list">
                          {c.options?.map((o) => (
                            <label key={o.value} className="check-field">
                              <input
                                type="checkbox"
                                checked={multiOf(v).includes(o.value)}
                                disabled={disabled}
                                onChange={() => formSet(c.key, toggleMulti(c, v, o.value))}
                              />
                              <span>{o.label}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                    );
                  return (
                    <label key={c.key} className={`field${wide ? ' span-2' : ''}`}>
                      {head}
                      {c.kind === 'select' ? (
                        <select className="dropdown-select" value={v} disabled={disabled} onChange={(e) => formSet(c.key, e.currentTarget.value)}>
                          {c.options?.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                      ) : c.kind === 'area' ? (
                        <textarea className="input-text" rows={3} value={v} maxLength={c.max} disabled={disabled} placeholder={c.placeholder} onChange={(e) => formSet(c.key, e.currentTarget.value)} />
                      ) : (
                        <input
                          className={`input-text${c.kind === 'num' ? ' num' : ''}`}
                          type={c.kind === 'date' ? 'date' : 'text'}
                          value={v}
                          maxLength={c.max}
                          disabled={disabled}
                          placeholder={c.placeholder}
                          inputMode={c.kind === 'num' ? (c.decimal ? 'decimal' : 'numeric') : undefined}
                          list={c.list ? `${name}-${c.key}` : undefined}
                          autoComplete="off"
                          onChange={(e) => {
                            const raw = e.currentTarget.value;
                            formSet(c.key, c.kind === 'num' ? formatNum(c, raw) : c.upper ? raw.toUpperCase() : raw);
                          }}
                        />
                      )}
                    </label>
                  );
                })}
              </div>
              {form.error && <div className="form-msg error">{form.error}</div>}
              <div className="modal-actions">
                <button type="button" className="btn-ghost" onClick={() => setForm(null)}>
                  Batal
                </button>
                {!form.key && allowAdd && (
                  <button type="button" className="btn-ghost" disabled={form.saving} onClick={() => void submitForm(true)}>
                    Simpan & tambah lagi
                  </button>
                )}
                <button type="submit" className="btn-primary-gradient" disabled={form.saving}>
                  {form.saving ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          )}
        </Modal>
      )}
    </section>
  );
}
