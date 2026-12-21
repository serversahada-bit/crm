'use client';

import { useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from 'react';
import { stableKeys } from '@/lib/rowKeys';
import { useUndo } from '@/lib/useUndo';
import { newSaveToken, SAVE_FAILED, withRetry } from '@/lib/retry';
import type { ClipboardEvent, FocusEvent, KeyboardEvent } from 'react';
import { AlertCircle, Check, Loader2, Trash2, Users } from 'lucide-react';
import { deleteTaskRow, saveTaskRow, toggleTaskAction } from '@/app/(crm)/aktivitas/actions';
import type { DailyTask, Periode } from '@/lib/checklist';
import { splitSheetLine } from '@/lib/promoForm';
import { Modal } from './Modal';
import { InputModeToggle, useInputMode } from './InputMode';
import { SheetGrid } from './SheetGrid';

// Sama dengan PERIODES di lib/checklist.ts (file itu memakai database, jadi tidak diimpor ke komponen klien).
const PERIODES: { value: Periode; label: string; hint: string }[] = [
  { value: 'harian', label: 'Harian', hint: 'dicentang setiap hari' },
  { value: 'pekanan', label: 'Pekanan', hint: 'cukup sekali dalam seminggu (Senin-Minggu)' },
  { value: 'bulanan', label: 'Bulanan', hint: 'cukup sekali dalam sebulan' },
];
const PERIODE_ORDER: Record<Periode, number> = { harian: 0, pekanan: 1, bulanan: 2 };

export interface SheetTask {
  id: number;
  tugas: string;
  periode: Periode;
  khusus: boolean; // tugas untuk orang tertentu (bukan semua orang)
  at: string | null; // waktu dicentang, null = belum
  by: string;
}

export interface PersonSheet {
  nama: string;
  tasks: SheetTask[];
}

type CheckMap = Record<string, { at: string; by: string } | null>; // kunci `${taskId}|${nama}`

const jam = (at: string) => at.slice(11, 16).replace(':', '.');
/** "2026-12-08 09:15:00" -> "8/12 09.15" (tugas pekanan / bulanan dicentang di hari lain). */
const tanggalJam = (at: string) => `${Number(at.slice(8, 10))}/${Number(at.slice(5, 7))} ${jam(at)}`;
const pad = (n: number) => String(n).padStart(2, '0');
const nowLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
};
const untukLabel = (untuk: string[]) => (untuk.length ? untuk.join(', ') : 'Semua orang');
const parsePeriode = (raw: string): Periode | null => {
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  if (/^(harian|daily|hari)/.test(s)) return 'harian';
  if (/^(pekanan|mingguan|weekly|minggu|pekan)/.test(s)) return 'pekanan';
  if (/^(bulanan|monthly|bulan)/.test(s)) return 'bulanan';
  return null;
};
const parseUntuk = (raw: string): string[] =>
  /^(semua|all|-)?$/i.test(raw.trim()) ? [] : [...new Set(raw.split(/[,;]+/).map((n) => n.trim().toUpperCase()).filter(Boolean))].sort();

// ================= Baris tugas (bisa diedit admin seperti spreadsheet) =================

type RowState = 'idle' | 'dirty' | 'saving' | 'error';

interface TaskRow {
  key: string;
  id: number | null;
  tugas: string;
  periode: Periode;
  untuk: string[];
  state: RowState;
  error: string;
}

let keySeq = 0;
const newKey = () => `t${Date.now().toString(36)}${(keySeq++).toString(36)}`;
const BLANK_ROWS = 2;

const fromTask = (t: DailyTask): TaskRow => ({ key: `id${t.id}`, id: t.id, tugas: t.tugas, periode: t.periode, untuk: t.untuk, state: 'idle', error: '' });
const blankRow = (): TaskRow => ({ key: newKey(), id: null, tugas: '', periode: 'harian', untuk: [], state: 'idle', error: '' });
const isBlank = (r: TaskRow) => !r.id && !r.tugas.trim();
const sameContent = (a: TaskRow, b: TaskRow) => a.tugas === b.tugas && a.periode === b.periode && a.untuk.join('|') === b.untuk.join('|');
const sortTasks = (list: DailyTask[]) => [...list].sort((a, b) => PERIODE_ORDER[a.periode] - PERIODE_ORDER[b.periode]);
const appliesTo = (r: TaskRow, nama: string) => r.untuk.length === 0 || r.untuk.includes(nama);

function withBlanks(rows: TaskRow[], enabled: boolean): TaskRow[] {
  if (!enabled) return rows;
  let trailing = 0;
  for (let i = rows.length - 1; i >= 0 && isBlank(rows[i]); i--) trailing++;
  return trailing >= BLANK_ROWS ? rows : [...rows, ...Array.from({ length: BLANK_ROWS - trailing }, blankRow)];
}

/**
 * Lembar kerja seperti spreadsheet: baris = tugas rutin, kolom = orang, sel = centang (jam centang tercatat).
 * CS hanya bisa mencentang kolomnya sendiri; admin bisa semua, dan langsung mengetik / mengubah / menghapus tugas di tabel.
 */
export function ChecklistBoard({
  tanggal,
  sheets,
  isAdmin,
  myName,
  tasks,
  names,
  crmNames,
  periodLabels,
}: {
  tanggal: string;
  sheets: PersonSheet[];
  isAdmin: boolean;
  myName: string;
  tasks: DailyTask[];
  names: string[];
  crmNames: string[];
  periodLabels: Record<Periode, string>;
}) {
  // ----- centang -----
  const checks = useMemo(() => {
    const map: CheckMap = {};
    for (const s of sheets) for (const t of s.tasks) map[`${t.id}|${s.nama}`] = t.at ? { at: t.at, by: t.by } : null;
    return map;
  }, [sheets]);
  const [, startTransition] = useTransition();
  const [shown, setOptimistic] = useOptimistic(checks, (map: CheckMap, c: { k: string; at: string | null }) => ({
    ...map,
    [c.k]: c.at ? { at: c.at, by: '' } : null,
  }));
  const canCheck = (nama: string) => isAdmin || nama === myName;

  const toggle = (taskId: number, nama: string) => {
    const k = `${taskId}|${nama}`;
    const done = !shown[k];
    const fd = new FormData();
    fd.set('tanggal', tanggal);
    fd.set('tugas', String(taskId));
    fd.set('nama', nama);
    fd.set('done', done ? '1' : '0');
    startTransition(async () => {
      setOptimistic({ k, at: done ? nowLocal() : null });
      await toggleTaskAction(fd);
    });
  };

  // ----- baris tugas -----
  const [rows, setRowsState] = useState<TaskRow[]>(() => stableKeys(withBlanks(sortTasks(tasks).map(fromTask), isAdmin), 't'));
  const rowsRef = useRef(rows);
  const setRows = (next: TaskRow[]) => {
    rowsRef.current = withBlanks(next, isAdmin);
    setRowsState(rowsRef.current);
  };
  const patch = (key: string, p: Partial<TaskRow>) => setRows(rowsRef.current.map((r) => (r.key === key ? { ...r, ...p } : r)));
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
  const [pickFor, setPickFor] = useState<string | null>(null);
  const [only, setOnly] = useState('all');

  // Data terbaru dari server: baris yang sedang tidak diedit ikut diperbarui.
  useEffect(() => {
    const server = new Map(tasks.map((t) => [t.id, t]));
    const local = new Set<number>();
    const merged: TaskRow[] = [];
    for (const row of rowsRef.current) {
      if (row.id === null) {
        merged.push(row);
        continue;
      }
      local.add(row.id);
      const t = server.get(row.id);
      if (row.state !== 'idle') merged.push(row);
      else if (t) merged.push({ ...fromTask(t), key: row.key });
    }
    const added = sortTasks(tasks.filter((t) => !local.has(t.id) && !deleted.current.has(t.id))).map(fromTask);
    if (added.length) {
      const firstBlank = merged.findIndex((r) => r.id === null && isBlank(r));
      merged.splice(firstBlank === -1 ? merged.length : firstBlank, 0, ...added);
    }
    rowsRef.current = withBlanks(merged, isAdmin);
    setRowsState(rowsRef.current);
  }, [tasks, isAdmin]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (rowsRef.current.some((r) => r.state === 'dirty' || r.state === 'saving')) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  function edit(key: string, p: Partial<TaskRow>) {
    const row = rowsRef.current.find((r) => r.key === key);
    if (!row) return;
    const next: TaskRow = { ...row, ...p, state: 'dirty', error: '' };
    if (isBlank(next)) next.state = 'idle';
    history.record(key, row, next);
    patch(key, next);
  }

  async function save(key: string) {
    const row = rowsRef.current.find((r) => r.key === key);
    if (!row || row.state !== 'dirty' || isBlank(row)) return;
    if (inflight.current.has(key)) {
      again.current.add(key);
      return;
    }
    if (!row.tugas.trim()) {
      patch(key, { state: 'error', error: 'Tugas tidak boleh kosong. Hapus barisnya kalau tidak dipakai.' });
      return;
    }
    const sent = row;
    inflight.current.add(key);
    patch(key, { state: 'saving', error: '' });
    let result: { id?: number; error?: string };
    try {
      result = await withRetry(() => saveTaskRow({ id: row.id, token: row.id ? undefined : tokenFor(key), tugas: row.tugas, periode: row.periode, untuk: row.untuk }));
    } catch {
      result = { error: SAVE_FAILED };
    }
    inflight.current.delete(key);
    if (result.id) tokens.current.delete(key);
    const now = rowsRef.current.find((r) => r.key === key);
    if (!now) return;
    const changed = !sameContent(now, sent);
    if (result.error) patch(key, { state: changed ? 'dirty' : 'error', error: result.error });
    else patch(key, { id: result.id ?? now.id, state: changed ? 'dirty' : 'idle', error: '' });
    if (again.current.delete(key) || changed) void save(key);
  }

  async function remove(row: TaskRow, ask = true) {
    if (row.id && ask && !confirm(`Hapus tugas "${row.tugas}"? Centang di hari-hari sebelumnya tetap tersimpan.`)) return;
    setRows(rowsRef.current.filter((r) => r.key !== row.key));
    if (row.id) {
      deleted.current.add(row.id);
      try {
        await deleteTaskRow(row.id);
      } catch {
        alert('Gagal menghapus. Muat ulang halaman lalu coba lagi.');
      }
    }
  }

  // Ctrl+Z / Ctrl+Y: kembalikan isian baris lalu simpan (baris baru yang jadi kosong lagi dihapus).
  const history = useUndo(gridRef, (key, vals) => {
    edit(key, vals as Partial<TaskRow>);
    const now = rowsRef.current.find((r) => r.key === key);
    if (!now) return;
    if (now.id && isBlank({ ...now, id: null })) void remove(now, false);
    else void save(key);
  });

  const focusTugas = (rowIdx: number) => {
    const el = gridRef.current?.querySelector<HTMLTextAreaElement>(`[data-row="${rowIdx}"]`);
    el?.focus();
    el?.select();
  };

  function onTugasFocus(e: FocusEvent<HTMLTextAreaElement>) {
    focusValue.current = e.currentTarget.value;
  }

  function onTugasKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    const el = e.currentTarget;
    const rowIdx = Number(el.dataset.row);
    const row = rowsRef.current[rowIdx];
    if (!row) return;
    if (e.key === 'Enter' && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      void save(row.key);
      focusTugas(rowIdx + 1);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      focusTugas(rowIdx + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      focusTugas(rowIdx - 1);
    } else if (e.key === 'Escape') {
      edit(row.key, { tugas: focusValue.current });
      el.blur();
    }
  }

  /** Tempel daftar tugas dari Google Sheet / Excel: kolom Tugas [| Periode | Untuk], satu tugas per baris. */
  function onTugasPaste(e: ClipboardEvent<HTMLTextAreaElement>) {
    const text = e.clipboardData.getData('text/plain');
    if (!text.includes('\n') && !text.includes('\t')) return;
    e.preventDefault();
    const start = Number(e.currentTarget.dataset.row);
    let work = [...rowsRef.current];
    const touched: string[] = [];
    let i = 0;
    for (const line of text.replace(/\r?\n$/, '').split(/\r?\n/)) {
      const [tugas = '', periode = '', untuk = ''] = splitSheetLine(line).map((x) => x.trim());
      if (!tugas || /^(tugas|task)$/i.test(tugas)) continue;
      let current = work[start + i];
      if (!current) {
        current = blankRow();
        work.push(current);
      }
      const next: TaskRow = {
        ...current,
        tugas: tugas.slice(0, 300),
        periode: parsePeriode(periode) ?? current.periode,
        untuk: untuk ? parseUntuk(untuk) : current.untuk,
        state: 'dirty',
        error: '',
      };
      history.record(next.key, current, next); // satu tempel = satu langkah Ctrl+Z
      work = work.map((r) => (r.key === next.key ? next : r));
      touched.push(next.key);
      i++;
    }
    setRows(work);
    for (const k of touched) void save(k);
  }

  // ----- tampilan -----
  const saved = rows.filter((r) => r.id !== null);
  // Kolom sendiri paling kiri, sisanya urut nama.
  const allPeople = names.filter((n) => saved.some((r) => appliesTo(r, n))).sort((a, b) => Number(b === myName) - Number(a === myName));
  const { mode } = useInputMode();
  const editTasks = isAdmin && mode !== 'crud'; // mode Form: tugas diatur lewat tabel Daftar tugas rutin
  const people = only === 'all' ? allPeople : allPeople.filter((n) => n === only);
  const stat = (nama: string) => {
    const mine = saved.filter((r) => appliesTo(r, nama));
    return { total: mine.length, done: mine.filter((r) => shown[`${r.id}|${nama}`]).length };
  };
  const unsaved = rows.filter((r) => r.state === 'dirty' || r.state === 'saving').length;
  const errors = rows.filter((r) => r.error).length;
  const picking = rows.find((r) => r.key === pickFor);

  return (
    <section className="card checklist-card">
      <div className="card-head">
        <div>
          <h3>Lembar Kerja · {periodLabels.harian}</h3>
          <p>
            Centang tugas yang sudah dikerjakan di kolom nama masing-masing, jam centang tercatat otomatis. Tugas pekanan cukup sekali seminggu
            ({periodLabels.pekanan}), bulanan sekali sebulan ({periodLabels.bulanan}).
            {editTasks && ' Admin bisa langsung mengetik, mengubah, dan menghapus tugas di tabel.'}
          </p>
        </div>
        <div className="checklist-tools">
          {isAdmin && <InputModeToggle />}
          {editTasks && (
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
          {allPeople.length > 1 && (
            <select className="dropdown-select" value={only} onChange={(e) => setOnly(e.currentTarget.value)} aria-label="Tampilkan kolom">
              <option value="all">Semua orang ({allPeople.length})</option>
              {allPeople.map((n) => (
                <option key={n} value={n}>
                  {n}
                  {n === myName ? ' (Anda)' : ''}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="empty">Belum ada tugas rutin untuk Anda. Minta SPV / admin mengisi daftar tugas.</div>
      ) : (
        <div className="table-wrapper checklist-wrapper">
          <table className="sheet-grid checklist-grid" style={{ minWidth: `${(editTasks ? 600 : 420) + people.length * 96}px` }}>
            <thead>
              <tr>
                <th className="col-no sticky-1">#</th>
                <th className="col-tugas sticky-2">Tugas</th>
                <th className="col-periode">Periode</th>
                {editTasks && <th className="col-untuk">Untuk</th>}
                {people.map((n) => {
                  const s = stat(n);
                  return (
                    <th key={n} className={`col-orang${n === myName ? ' is-me' : ''}`} title={n}>
                      <span className="orang-nama">{n}</span>
                      <span className={`orang-count${s.total && s.done === s.total ? ' done' : ''}`}>
                        {s.done}/{s.total}
                      </span>
                    </th>
                  );
                })}
                {editTasks && <th className="col-aksi" aria-label="Aksi" />}
              </tr>
            </thead>
            <tbody ref={gridRef}>
              {(editTasks ? rows : rows.filter((r) => r.id !== null)).map((row, rowIdx) => {
                const blank = isBlank(row);
                return (
                  <tr
                    key={row.key}
                    className={[blank ? 'is-blank' : '', row.state === 'error' ? 'is-error' : '', `periode-${row.periode}`].filter(Boolean).join(' ')}
                  >
                    <td className="col-no sticky-1">
                      {row.state === 'saving' ? (
                        <Loader2 size={13} className="spin" aria-label="Menyimpan" />
                      ) : row.error ? (
                        <span title={row.error} className="sheet-err">
                          <AlertCircle size={14} aria-label={row.error} />
                        </span>
                      ) : row.state === 'dirty' ? (
                        <span className="sheet-dot" title="Belum tersimpan" />
                      ) : (
                        <span>{blank ? '' : rowIdx + 1}</span>
                      )}
                    </td>
                    <td className="col-tugas sticky-2">
                      {editTasks ? (
                        <textarea
                          className="sheet-cell"
                          rows={1}
                          maxLength={300}
                          data-row={rowIdx}
                          aria-label={`Tugas baris ${rowIdx + 1}`}
                          value={row.tugas}
                          placeholder={blank ? '+ Ketik tugas baru...' : undefined}
                          spellCheck={false}
                          onFocus={onTugasFocus}
                          onKeyDown={onTugasKeyDown}
                          onPaste={onTugasPaste}
                          onChange={(e) => edit(row.key, { tugas: e.currentTarget.value })}
                          onBlur={() => void save(row.key)}
                        />
                      ) : (
                        <div className="sheet-text">
                          {row.tugas}
                          {row.untuk.length > 0 && <span className="pill tone-info">khusus</span>}
                        </div>
                      )}
                    </td>
                    <td className="col-periode">
                      {editTasks ? (
                        <select
                          className={`sheet-cell sheet-periode periode-${row.periode}`}
                          aria-label={`Periode baris ${rowIdx + 1}`}
                          value={row.periode}
                          onChange={(e) => {
                            edit(row.key, { periode: e.currentTarget.value as Periode });
                            void save(row.key);
                          }}
                        >
                          {PERIODES.map((p) => (
                            <option key={p.value} value={p.value}>
                              {p.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <div className={`sheet-text sheet-periode periode-${row.periode}`}>{PERIODES.find((p) => p.value === row.periode)?.label}</div>
                      )}
                    </td>
                    {editTasks && (
                      <td className="col-untuk">
                        <button
                          type="button"
                          className={`sheet-cell sheet-untuk${row.untuk.length ? ' khusus' : ''}`}
                          title={untukLabel(row.untuk)}
                          onClick={() => setPickFor(row.key)}
                        >
                          <Users size={12} /> {untukLabel(row.untuk)}
                        </button>
                      </td>
                    )}
                    {people.map((n) => {
                      if (!row.id || !appliesTo(row, n)) return <td key={n} className={`col-orang ck-na${n === myName ? ' is-me' : ''}`} />;
                      const c = shown[`${row.id}|${n}`];
                      const editable = canCheck(n);
                      return (
                        <td key={n} className={`col-orang${c ? ' ck-done' : ''}${n === myName ? ' is-me' : ''}`}>
                          <label className="ck-cell" title={c ? `Dicentang ${c.at.slice(0, 16)}${c.by ? ` oleh ${c.by}` : ''}` : editable ? 'Klik untuk mencentang' : `Hanya ${n} atau admin`}>
                            <input type="checkbox" checked={!!c} disabled={!editable} onChange={() => toggle(row.id!, n)} aria-label={`${row.tugas} - ${n}`} />
                            {c && <span className="ck-time">{row.periode === 'harian' ? jam(c.at) : tanggalJam(c.at)}</span>}
                          </label>
                        </td>
                      );
                    })}
                    {editTasks && (
                      <td className="col-aksi">
                        {!blank && (
                          <button type="button" className="icon-link danger" title="Hapus tugas" aria-label={`Hapus tugas baris ${rowIdx + 1}`} tabIndex={-1} onClick={() => void remove(row)}>
                            <Trash2 size={14} />
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {errors > 0 && (
        <div className="sheet-errors">
          {rows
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
        Sel abu-abu = bukan tugas orang itu. CS hanya bisa mencentang kolomnya sendiri.
        {editTasks && (
          <>
            {' '}
            Tugas baru: ketik di baris kosong paling bawah, tersimpan otomatis. Klik sel <strong>Untuk</strong> untuk memilih orangnya. Bisa juga copy
            daftar tugas dari Google Sheet / Excel (kolom Tugas, Periode, Untuk) lalu tempel di sel Tugas. <kbd>Enter</kbd> / <kbd>↓</kbd> pindah ke
            bawah, <kbd>Esc</kbd> batalkan isian.
          </>
        )}
      </p>

      {isAdmin && !editTasks && (
        <SheetGrid
          name="tugas-rutin"
          mode="crud"
          itemLabel="tugas"
          records={sortTasks(tasks).map((t) => ({ id: t.id, values: { tugas: t.tugas, periode: t.periode, untuk: t.untuk.join(',') } }))}
          columns={[
            { key: 'tugas', label: 'Tugas', width: 340, kind: 'area', bold: true, max: 300, sticky: true },
            { key: 'periode', label: 'Periode', width: 110, kind: 'select', options: PERIODES.map((p) => ({ value: p.value, label: p.label })) },
            { key: 'untuk', label: 'Untuk', width: 320, kind: 'multi', options: names.map((n) => ({ value: n, label: n })), emptyText: 'Semua orang' },
          ]}
          defaults={{ tugas: '', periode: 'harian', untuk: '' }}
          required={['tugas']}
          save={async (id, v) => saveTaskRow({ id, token: v.__token, tugas: v.tugas, periode: v.periode, untuk: v.untuk.split(',').filter(Boolean) })}
          remove={deleteTaskRow}
          deleteLabel={(v) => `tugas "${v.tugas}"? Centang di hari-hari sebelumnya tetap tersimpan`}
          title={<strong>Daftar tugas rutin</strong>}
          help="Untuk: kosongkan semua centang = semua orang, atau centang orang tertentu."
        />
      )}

      {editTasks && (
        <Modal open={!!picking} onClose={() => setPickFor(null)} title="Tugas ini untuk siapa?">
          {picking && (
            <UntukPicker
              key={picking.key}
              initial={picking.untuk}
              names={names}
              crmNames={crmNames}
              onApply={(untuk) => {
                const key = picking.key;
                setPickFor(null);
                edit(key, { untuk });
                void save(key);
              }}
            />
          )}
        </Modal>
      )}
    </section>
  );
}

/** Pilih "semua orang" atau beberapa orang tertentu untuk satu tugas. */
function UntukPicker({
  initial,
  names,
  crmNames,
  onApply,
}: {
  initial: string[];
  names: string[];
  crmNames: string[];
  onApply: (untuk: string[]) => void;
}) {
  const [mode, setMode] = useState<'semua' | 'pilih'>(initial.length ? 'pilih' : 'semua');
  const [picked, setPicked] = useState<Set<string>>(new Set(initial));
  const [lain, setLain] = useState('');
  const options = [...new Set([...names, ...initial])].sort();
  const toggle = (n: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(n)) next.delete(n);
      else next.add(n);
      return next;
    });
  const result = mode === 'semua' ? [] : [...new Set([...picked, ...parseUntuk(lain)])].sort();

  return (
    <div className="auth-form task-form">
      <fieldset className="task-untuk">
        <div className="radio-row">
          <label>
            <input type="radio" checked={mode === 'semua'} onChange={() => setMode('semua')} /> Semua orang
          </label>
          <label>
            <input type="radio" checked={mode === 'pilih'} onChange={() => setMode('pilih')} /> Orang tertentu
          </label>
        </div>
        {mode === 'pilih' && (
          <>
            <div className="task-names">
              {options.map((n) => (
                <label key={n} className={picked.has(n) ? 'on' : undefined}>
                  <input type="checkbox" checked={picked.has(n)} onChange={() => toggle(n)} /> {n}
                </label>
              ))}
            </div>
            <div className="task-names-tools">
              {crmNames.length > 0 && (
                <button type="button" className="btn-ghost btn-sm" onClick={() => setPicked((prev) => new Set([...prev, ...crmNames]))}>
                  <Users size={13} /> Pilih Tim CRM ({crmNames.length})
                </button>
              )}
              {picked.size > 0 && (
                <button type="button" className="link" onClick={() => setPicked(new Set())}>
                  Kosongkan pilihan
                </button>
              )}
            </div>
            <label className="field">
              <span>Nama lain yang belum ada di daftar</span>
              <input className="input-text" value={lain} onChange={(e) => setLain(e.currentTarget.value)} placeholder="mis. MIDA, RINA (pisahkan dengan koma)" />
            </label>
          </>
        )}
      </fieldset>
      <div className="modal-actions">
        <button type="button" className="btn-primary-gradient" disabled={mode === 'pilih' && result.length === 0} onClick={() => onApply(result)}>
          Simpan
        </button>
      </div>
    </div>
  );
}
