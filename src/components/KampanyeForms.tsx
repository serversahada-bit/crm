'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { stableKeys } from '@/lib/rowKeys';
import { useUndo } from '@/lib/useUndo';
import { newSaveToken, SAVE_FAILED, withRetry } from '@/lib/retry';
import type { FocusEvent, KeyboardEvent } from 'react';
import Link from 'next/link';
import { AlertCircle, Check, ChevronRight, ListChecks, Loader2, Trash2 } from 'lucide-react';
import { deleteCampaignRow, matchClosingAction, saveCampaignRow } from '@/app/(crm)/kampanye/actions';
import { PRODUCT_FILTERS } from '@/lib/normalize';
import { formatNumber, formatPercent } from '@/utils/formatters';
import { FormMessage, SubmitButton } from './AuthForms';
import { Modal } from './Modal';
import { InputModeToggle, useInputMode } from './InputMode';
import { SheetColumn, SheetGrid, SheetValues } from './SheetGrid';

/** Popup untuk menempel rekap closing tim (no. HP / kode booking) dan mencocokkannya dengan closing sistem. */
export function MatchClosingButton({ campaignId }: { campaignId: number }) {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState(0);
  return (
    <>
      <button
        type="button"
        className="btn-primary-gradient"
        onClick={() => {
          setKey((k) => k + 1);
          setOpen(true);
        }}
      >
        <ListChecks size={15} /> Cocokkan dengan closingan tim
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Cocokkan dengan Closingan Tim">
        <MatchClosingForm key={key} campaignId={campaignId} />
      </Modal>
    </>
  );
}

function MatchClosingForm({ campaignId }: { campaignId: number }) {
  const [state, action] = useActionState(matchClosingAction, undefined);
  return (
    <form action={action} className="auth-form">
      <input type="hidden" name="id" value={campaignId} />
      <p className="muted-small">
        Copy dari rekap closing tim (Google Sheet / Excel), lalu tempel di sini: boleh satu kolom, beberapa kolom, atau baris lengkap.{' '}
        <strong>No. HP</strong>, <strong>kode booking</strong>, dan <strong>resi</strong> diambil otomatis; nama, tanggal, dan qty diabaikan.
        Closing yang cocok ditandai <strong>valid</strong> dan pindah ke tab &quot;Closing valid&quot;.
      </p>
      <label className="field">
        <span>Rekap closing tim</span>
        <textarea
          className="input-text"
          name="data"
          rows={8}
          placeholder={'081234567890\n0857 1234 5678\tBu Sri\t2 box\n261102RJBDA01\nIDV8000524920404'}
          required
        />
      </label>
      <FormMessage state={state} />
      {state?.unmatched && state.unmatched.length > 0 && <UnmatchedList entries={state.unmatched} more={state.more ?? 0} />}
      <SubmitButton pending="Mencocokkan...">Cocokkan</SubmitButton>
    </form>
  );
}

/** Isian tim yang tidak dihitung closing, dikelompokkan per alasan (alasan dengan isian terbanyak di atas). */
function UnmatchedList({ entries, more }: { entries: { token: string; reason: string }[]; more: number }) {
  const groups = new Map<string, string[]>();
  for (const e of entries) {
    const list = groups.get(e.reason);
    if (list) list.push(e.token);
    else groups.set(e.reason, [e.token]);
  }
  return (
    <div className="match-result">
      <strong>Tidak dihitung closing kampanye ini:</strong>
      {[...groups].sort((a, b) => b[1].length - a[1].length).map(([reason, tokens]) => (
        <div key={reason}>
          <p className="muted-small">
            {reason} ({tokens.length})
          </p>
          <div>
            {tokens.map((t) => (
              <code key={t}>{t}</code>
            ))}
          </div>
        </div>
      ))}
      {more > 0 && <p className="muted-small">… dan {more} isian lain.</p>}
    </div>
  );
}

// ================= Tabel isian kampanye (seperti spreadsheet) =================

export type CampaignSheetRecord = {
  id: number;
  nama: string;
  segmen: string;
  produk: string;
  mulai: string;
  selesai: string | null;
  targetCr: number;
};

export type CampaignSheetStat = {
  target: number;
  closing: number;
  needed: number;
  cr: number;
  status: 'Belum mulai' | 'Berjalan' | 'Selesai';
};

type Col = 'nama' | 'segmen' | 'produk' | 'mulai' | 'selesai' | 'targetCr';
const COLS: Col[] = ['nama', 'segmen', 'produk', 'mulai', 'selesai', 'targetCr'];
/** Kolom yang hanya bisa diganti selama kampanye belum mulai. */
const LOCKED_WHEN_RUNNING: Col[] = ['segmen', 'produk', 'mulai'];
const BLANK_ROWS = 2;
const STATUS_TONE = { 'Belum mulai': 'info', Berjalan: 'warning', Selesai: '' } as const;

type RowState = 'idle' | 'dirty' | 'saving' | 'error';

interface Row {
  key: string;
  id: number | null;
  nama: string;
  segmen: string;
  produk: string;
  mulai: string;
  selesai: string;
  targetCr: string;
  state: RowState;
  error: string;
}

type Defaults = { segmen: string; produk: string; mulai: string; targetCr: string };

let keySeq = 0;
const newKey = () => `k${Date.now().toString(36)}${(keySeq++).toString(36)}`;
const crText = (n: number) => String(n).replace('.', ',');

const fromRecord = (c: CampaignSheetRecord): Row => ({
  key: `id${c.id}`,
  id: c.id,
  nama: c.nama,
  segmen: c.segmen,
  produk: c.produk,
  mulai: c.mulai,
  selesai: c.selesai ?? '',
  targetCr: crText(c.targetCr),
  state: 'idle',
  error: '',
});

const blankRow = (d: Defaults): Row => ({ key: newKey(), id: null, nama: '', selesai: '', state: 'idle', error: '', ...d });
const isBlank = (r: Row) => !r.id && !r.nama.trim();
const sameContent = (a: Row, b: Row) => COLS.every((c) => a[c] === b[c]);

function withBlanks(rows: Row[], d: Defaults): Row[] {
  let trailing = 0;
  for (let i = rows.length - 1; i >= 0 && isBlank(rows[i]); i--) trailing++;
  return trailing >= BLANK_ROWS ? rows : [...rows, ...Array.from({ length: BLANK_ROWS - trailing }, () => blankRow(d))];
}

/**
 * Daftar kampanye yang langsung bisa diisi seperti spreadsheet (admin). Baris kosong di bawah = kampanye baru:
 * dibuat begitu baris ditinggalkan / Enter, saat itu daftar customer segmennya dibekukan.
 * Baris yang sudah ada tersimpan otomatis setiap sel ditinggalkan.
 */
type KampanyeSheetProps = {
  summary?: React.ReactNode; // mis. "3 kampanye · data per 18 Des 2026"
  campaigns: CampaignSheetRecord[];
  stats: Record<number, CampaignSheetStat>;
  segments: { id: string; label: string; count: number }[];
  defaults: Defaults;
};

/** Daftar kampanye: mode Excel (ketik langsung) atau mode Form (Tambah / Edit / Hapus), sesuai pilihan user. */
export function KampanyeSheet(props: KampanyeSheetProps) {
  const { mode } = useInputMode();
  return mode === 'crud' ? <KampanyeCrud {...props} /> : <KampanyeExcel {...props} />;
}

/** Mode Form: tabel baca saja + form popup dari kolom yang sama, disimpan dengan server action yang sama. */
function KampanyeCrud({ summary, campaigns, stats, segments, defaults }: KampanyeSheetProps) {
  const seg = (s: { label: string; count: number }) => `${s.label} (${s.count.toLocaleString('id-ID')})`;
  const records = campaigns.map((c) => {
    const st = stats[c.id];
    return {
      id: c.id,
      values: {
        nama: c.nama,
        segmen: c.segmen,
        produk: c.produk,
        mulai: c.mulai,
        selesai: c.selesai ?? '',
        targetCr: crText(c.targetCr),
        _locked: st && st.status !== 'Belum mulai' ? '1' : '',
        _target: st ? formatNumber(st.target) : '',
        _closing: st ? `${formatNumber(st.closing)} / ${formatNumber(st.needed)}` : '',
        _cr: st ? formatPercent(st.cr, 2) : '',
        _status: st?.status ?? '',
      },
    };
  });
  const locked = (v: SheetValues) => v._locked === '1';
  const columns: SheetColumn[] = [
    { key: 'nama', label: 'Nama kampanye', width: 230, kind: 'text', sticky: true, bold: true, max: 150, placeholder: "mis. Treatment Can't Lose Them" },
    { key: 'segmen', label: 'Segmen target', width: 175, kind: 'select', options: segments.map((s) => ({ value: s.id, label: seg(s) })), disabled: locked },
    { key: 'produk', label: 'Produk', width: 160, kind: 'select', options: PRODUCT_FILTERS.map((p) => ({ value: p.value, label: p.label })), disabled: locked },
    { key: 'mulai', label: 'Mulai', width: 108, kind: 'date', disabled: locked },
    { key: 'selesai', label: 'Selesai', width: 108, kind: 'date' },
    { key: 'targetCr', label: 'Target CR', width: 84, title: 'Target CR (%)', kind: 'num', decimal: true },
    { key: 'target', label: 'Target', width: 72, kind: 'calc', calc: (v) => v._target },
    { key: 'closing', label: 'Closing', width: 84, kind: 'calc', calc: (v) => v._closing },
    { key: 'cr', label: 'CR', width: 72, kind: 'calc', calc: (v) => v._cr },
    {
      key: 'status',
      label: 'Status',
      width: 104,
      kind: 'calc',
      calc: (v) => (v._status ? <span className={`pill tone-${STATUS_TONE[v._status as keyof typeof STATUS_TONE]}`}>{v._status}</span> : ''),
    },
  ];
  return (
    <SheetGrid
      name="kampanye"
      mode="crud"
      itemLabel="kampanye"
      records={records}
      columns={columns}
      defaults={{ nama: '', selesai: '', ...defaults }}
      required={['nama', 'segmen', 'produk', 'mulai', 'targetCr']}
      save={async (id, v) => {
        const r = await saveCampaignRow({ id, token: v.__token, nama: v.nama, segmen: v.segmen, produk: v.produk, mulai: v.mulai, selesai: v.selesai, targetCr: v.targetCr });
        return r.error ? r : { id: r.id };
      }}
      remove={deleteCampaignRow}
      deleteLabel={(v) => `kampanye "${v.nama}"? Daftar customer dan validasi closing-nya ikut terhapus`}
      rowActions={(id) => (
        <Link className="icon-link" href={`/kampanye/${id}`} title="Buka detail kampanye">
          <ChevronRight size={15} />
        </Link>
      )}
      title={summary}
      help="Saat kampanye baru disimpan, daftar customer segmennya dibekukan. Segmen, produk, dan tanggal mulai hanya bisa diganti selama kampanye belum mulai (daftar customer diambil ulang otomatis)."
    />
  );
}

function KampanyeExcel({ summary, campaigns, stats, segments, defaults }: KampanyeSheetProps) {
  const [rows, setRowsState] = useState<Row[]>(() => stableKeys(withBlanks(campaigns.map(fromRecord), defaults), 'k'));
  const rowsRef = useRef(rows);
  const setRows = (next: Row[]) => {
    rowsRef.current = withBlanks(next, defaults);
    setRowsState(rowsRef.current);
  };
  const patch = (key: string, p: Partial<Row>) => setRows(rowsRef.current.map((r) => (r.key === key ? { ...r, ...p } : r)));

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

  // Data terbaru dari server: baris yang sedang tidak diedit ikut diperbarui, kampanye baru dari orang lain ikut masuk.
  useEffect(() => {
    const server = new Map(campaigns.map((c) => [c.id, c]));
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
      else if (rec) merged.push({ ...fromRecord(rec), key: row.key });
    }
    const added = campaigns.filter((c) => !local.has(c.id) && !deleted.current.has(c.id)).map(fromRecord);
    if (added.length) {
      const firstBlank = merged.findIndex((r) => r.id === null && isBlank(r));
      merged.splice(firstBlank === -1 ? merged.length : firstBlank, 0, ...added);
    }
    rowsRef.current = withBlanks(merged, defaults);
    setRowsState(rowsRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaigns]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (rowsRef.current.some((r) => r.state === 'dirty' || r.state === 'saving')) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  function edit(key: string, col: Col, value: string) {
    const row = rowsRef.current.find((r) => r.key === key);
    if (!row) return;
    const next: Row = { ...row, [col]: value, state: 'dirty', error: '' };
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
    const sent = row;
    inflight.current.add(key);
    patch(key, { state: 'saving', error: '' });
    let result: { id?: number; error?: string };
    try {
      result = await withRetry(() =>
        saveCampaignRow({
          id: row.id,
          token: row.id ? undefined : tokenFor(key),
          nama: row.nama,
          segmen: row.segmen,
          produk: row.produk,
          mulai: row.mulai,
          selesai: row.selesai,
          targetCr: row.targetCr,
        }),
      );
    } catch {
      result = { error: SAVE_FAILED };
    }
    inflight.current.delete(key);
    if (result.id) tokens.current.delete(key);
    const now = rowsRef.current.find((r) => r.key === key);
    if (!now) return;
    const changed = !sameContent(now, sent);
    if (result.error) patch(key, { state: changed ? 'dirty' : 'error', error: result.error });
    else patch(key, { id: result.id ?? now.id, nama: changed ? now.nama : now.nama.trim(), state: changed ? 'dirty' : 'idle', error: '' });
    if (again.current.delete(key) || (changed && now.id)) void save(key);
  }

  async function remove(row: Row, ask = true) {
    if (row.id && ask && !confirm(`Hapus kampanye "${row.nama}"? Daftar customer dan validasi closing-nya ikut terhapus.`)) return;
    setRows(rowsRef.current.filter((r) => r.key !== row.key));
    if (row.id) {
      deleted.current.add(row.id);
      try {
        await deleteCampaignRow(row.id);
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

  const focusCell = (rowIdx: number, colIdx: number) => {
    const el = gridRef.current?.querySelector<HTMLElement>(`[data-cell="${rowIdx}-${colIdx}"]`);
    el?.focus();
    if (el instanceof HTMLInputElement && el.type === 'text') el.select();
  };

  /** Navigasi keyboard; baris & kolom dibaca dari atribut data-cell ("baris-kolom"). */
  function onCellKeyDown(e: KeyboardEvent<HTMLElement>) {
    const el = e.currentTarget;
    const [rowIdx, colIdx] = (el.dataset.cell ?? '').split('-').map(Number);
    const row = rowsRef.current[rowIdx];
    if (!row) return;
    const plainText = el instanceof HTMLInputElement && el.type === 'text';
    if (e.key === 'Enter' && !e.shiftKey && !e.altKey && !(el instanceof HTMLSelectElement)) {
      e.preventDefault();
      void save(row.key);
      focusCell(rowIdx + 1, colIdx);
    } else if (e.key === 'ArrowDown' && plainText) {
      e.preventDefault();
      focusCell(rowIdx + 1, colIdx);
    } else if (e.key === 'ArrowUp' && plainText) {
      e.preventDefault();
      focusCell(rowIdx - 1, colIdx);
    } else if (e.key === 'Escape') {
      edit(row.key, COLS[colIdx], focusValue.current);
      el.blur();
    }
  }

  const onCellFocus = (e: FocusEvent<HTMLInputElement | HTMLSelectElement>) => {
    focusValue.current = e.currentTarget.value;
  };

  const unsaved = rows.filter((r) => r.state === 'dirty' || r.state === 'saving').length;
  const errors = rows.filter((r) => r.error).length;
  const segLabel = (s: { label: string; count: number }) => `${s.label} (${s.count.toLocaleString('id-ID')})`;

  return (
    <>
      <div className="table-toolbar sheet-toolbar">
        <span>
          {summary} <span className="muted-small">· ketik langsung di tabel, baris kosong paling bawah untuk kampanye baru</span>
        </span>
        <InputModeToggle />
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
      </div>
      <div className="table-wrapper">
        <table className="sheet-grid kampanye-sheet">
          <thead>
            <tr>
              <th className="col-no">#</th>
              <th className="col-knama">Nama kampanye</th>
              <th className="col-segmen">Segmen target</th>
              <th className="col-produk">Produk</th>
              <th className="col-tgl">Mulai</th>
              <th className="col-tgl">Selesai</th>
              <th className="col-cr" title="Target CR (%)">Target CR</th>
              <th className="col-angka">Target</th>
              <th className="col-angka">Closing</th>
              <th className="col-angka">CR</th>
              <th className="col-kstatus">Status</th>
              <th className="col-aksi2" aria-label="Aksi" />
            </tr>
          </thead>
          <tbody ref={gridRef}>
            {rows.map((row, rowIdx) => {
              const blank = isBlank(row);
              const stat = row.id ? stats[row.id] : undefined;
              const locked = !!stat && stat.status !== 'Belum mulai';
              const common = (col: Col, colIdx: number) => ({
                'data-cell': `${rowIdx}-${colIdx}`,
                'aria-label': `${col} baris ${rowIdx + 1}`,
                disabled: locked && LOCKED_WHEN_RUNNING.includes(col),
                title: locked && LOCKED_WHEN_RUNNING.includes(col) ? 'Tidak bisa diubah: kampanye sudah berjalan' : undefined,
              });
              const onSelect = (col: Col, value: string) => {
                edit(row.key, col, value);
                if (row.id) void save(row.key);
              };
              return (
                <tr
                  key={row.key}
                  className={[blank ? 'is-blank' : '', row.state === 'error' ? 'is-error' : ''].filter(Boolean).join(' ') || undefined}
                  // Baris lama tersimpan tiap sel ditinggalkan; baris baru baru dibuat saat seluruh baris ditinggalkan.
                  onBlur={(e) => {
                    if (row.id || !e.currentTarget.contains(e.relatedTarget as Node | null)) void save(row.key);
                  }}
                >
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
                      <span>{blank ? '' : rowIdx + 1}</span>
                    )}
                  </td>
                  <td className="col-knama">
                    <input
                      {...common('nama', 0)} onFocus={onCellFocus} onKeyDown={onCellKeyDown}
                      className="sheet-cell strong"
                      value={row.nama}
                      placeholder={blank ? '+ Ketik nama kampanye baru...' : undefined}
                      maxLength={150}
                      autoComplete="off"
                      onChange={(e) => edit(row.key, 'nama', e.currentTarget.value)}
                    />
                  </td>
                  <td className="col-segmen">
                    <select {...common('segmen', 1)} onFocus={onCellFocus} onKeyDown={onCellKeyDown} className="sheet-cell" value={row.segmen} onChange={(e) => onSelect('segmen', e.currentTarget.value)}>
                      {segments.map((s) => (
                        <option key={s.id} value={s.id}>
                          {segLabel(s)}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="col-produk">
                    <select {...common('produk', 2)} onFocus={onCellFocus} onKeyDown={onCellKeyDown} className="sheet-cell" value={row.produk} onChange={(e) => onSelect('produk', e.currentTarget.value)}>
                      {PRODUCT_FILTERS.map((p) => (
                        <option key={p.value} value={p.value}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="col-tgl">
                    <input {...common('mulai', 3)} onFocus={onCellFocus} onKeyDown={onCellKeyDown} className="sheet-cell" type="date" value={row.mulai} required onChange={(e) => edit(row.key, 'mulai', e.currentTarget.value)} />
                  </td>
                  <td className="col-tgl">
                    <input {...common('selesai', 4)} onFocus={onCellFocus} onKeyDown={onCellKeyDown} className="sheet-cell" type="date" value={row.selesai} onChange={(e) => edit(row.key, 'selesai', e.currentTarget.value)} />
                  </td>
                  <td className="col-cr">
                    <input
                      {...common('targetCr', 5)} onFocus={onCellFocus} onKeyDown={onCellKeyDown}
                      className="sheet-cell num"
                      value={row.targetCr}
                      inputMode="decimal"
                      maxLength={6}
                      autoComplete="off"
                      onChange={(e) => edit(row.key, 'targetCr', e.currentTarget.value)}
                    />
                  </td>
                  <td className="col-angka num sheet-ro">{stat ? formatNumber(stat.target) : ''}</td>
                  <td className="col-angka num sheet-ro">{stat ? `${formatNumber(stat.closing)} / ${formatNumber(stat.needed)}` : ''}</td>
                  <td className="col-angka num sheet-ro strong">{stat ? formatPercent(stat.cr, 2) : ''}</td>
                  <td className="col-kstatus sheet-ro">{stat && <span className={`pill tone-${STATUS_TONE[stat.status]}`}>{stat.status}</span>}</td>
                  <td className="col-aksi2">
                    {row.id && (
                      <Link className="icon-link" href={`/kampanye/${row.id}`} title="Buka detail kampanye" tabIndex={-1}>
                        <ChevronRight size={15} />
                      </Link>
                    )}
                    {!blank && (
                      <button type="button" className="icon-link danger" title="Hapus kampanye" aria-label={`Hapus baris ${rowIdx + 1}`} tabIndex={-1} onClick={() => void remove(row)}>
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
        Kampanye baru: ketik nama di baris kosong, pilih segmen, produk, tanggal, dan target CR. Kampanye dibuat saat kamu pindah dari baris itu
        (atau <kbd>Enter</kbd>), dan saat itu daftar customer segmennya dibekukan. Perubahan di baris yang sudah ada tersimpan otomatis. Segmen, produk,
        dan tanggal mulai hanya bisa diganti selama kampanye belum mulai (daftar customer diambil ulang otomatis). Angka customer di segmen dihitung
        untuk produk Gamamilk. <kbd>Tab</kbd> ke kanan, <kbd>Enter</kbd> / <kbd>↓</kbd> ke bawah, <kbd>Esc</kbd> batalkan isian sel. Klik{' '}
        <ChevronRight size={12} /> untuk detail & daftar customer.
      </p>
    </>
  );
}
