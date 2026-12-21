'use client';

import { useActionState, useEffect, useMemo, useRef, useState } from 'react';
import { stableKeys } from '@/lib/rowKeys';
import { useUndo } from '@/lib/useUndo';
import { newSaveToken, SAVE_FAILED, withRetry } from '@/lib/retry';
import type { ClipboardEvent, KeyboardEvent } from 'react';
import { AlertCircle, Check, Download, FileSpreadsheet, Loader2, Search, Trash2, Upload } from 'lucide-react';
import { deletePromoRow, savePromoRow, uploadJadwalPromo } from '@/app/(crm)/jadwal-promo/actions';
import { JadwalPromoRecord, JP_PRODUCTS, jpProductLabel, JpProduct, parseProducts, promoUpsell, VALUE_CREATION } from '@/lib/jadwalPromoForm';
import { parseMoney, parseSheetDate, splitSheetLine } from '@/lib/promoForm';
import { formatNumber } from '@/utils/formatters';
import { FormMessage, SubmitButton } from './AuthForms';
import { Modal } from './Modal';
import { InputModeToggle, useInputMode } from './InputMode';
import { SheetColumn, SheetGrid, SheetValues } from './SheetGrid';

type Filter<T extends string> = 'all' | T;

/** Sub menu "Tabel Jadwal": filter produk / cari, upload & export, lalu tabel promo yang langsung diisi seperti spreadsheet. */
export function JadwalPromoManager({
  month,
  records,
  initialProduk,
  today,
  exportQuery,
}: {
  month: string;
  records: JadwalPromoRecord[];
  initialProduk: Filter<JpProduct>;
  today: string; // "YYYY-MM-DD" (WIB)
  exportQuery: string; // rentang tanggal untuk tombol Export
}) {
  const [produk, setProduk] = useState<Filter<JpProduct>>(initialProduk);
  const [query, setQuery] = useState('');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadKey, setUploadKey] = useState(0);
  const sorted = useMemo(() => sortFromToday(records, today), [records, today]);
  const { mode } = useInputMode();

  const toolbar = (
        <div className="filter-bar boxed promo-toolbar">
          <label className="field">
            <span>Produk</span>
            <select className="dropdown-select" value={produk} onChange={(e) => setProduk(e.currentTarget.value as Filter<JpProduct>)}>
              <option value="all">Semua produk</option>
              {JP_PRODUCTS.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field grow">
            <span>Cari</span>
            <div className="input-icon">
              <Search size={15} />
              <input className="input-text" value={query} onChange={(e) => setQuery(e.currentTarget.value)} placeholder="Promo, peruntukan, evaluasi..." />
            </div>
          </label>
          <div className="promo-toolbar-actions">
            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                setUploadKey((k) => k + 1);
                setUploadOpen(true);
              }}
            >
              <Upload size={15} /> Upload File
            </button>
            <a className="btn-ghost" href={`/api/export/jadwal-promo?${exportQuery}`}>
              <Download size={15} /> Export
            </a>
          </div>
        </div>
  );

  return (
    <>
      {mode === 'crud' ? (
        <PromoCrud month={month} records={sorted} produk={produk} query={query} toolbar={toolbar} />
      ) : (
        <PromoSheet month={month} records={sorted} produk={produk} query={query} today={today}>
          {toolbar}
        </PromoSheet>
      )}

      <Modal open={uploadOpen} onClose={() => setUploadOpen(false)} title="Upload Jadwal Promo">
        <UploadPromoForm key={uploadKey} month={month} />
      </Modal>
    </>
  );
}

/** Upload file Excel / CSV jadwal promo; bulan yang ada di file diganti isinya. */
function UploadPromoForm({ month }: { month: string }) {
  const [state, action] = useActionState(uploadJadwalPromo, undefined);
  return (
    <form action={action} className="auth-form">
      <input type="hidden" name="bulan" value={month} />
      <p className="muted-small">
        Isi jadwal promo sebulan di Excel / Google Sheet (download sebagai .xlsx atau .csv), lalu upload di sini. Kolom dikenali dari judulnya,
        jadi urutannya bebas. Promo semua bulan yang ada di file <strong>menggantikan</strong> isi bulan tsb, jadi upload ulang tidak membuat data dobel.
      </p>
      <a className="link" href={`/api/export/jadwal-promo?template=1&bulan=${month}`}>
        <FileSpreadsheet size={14} /> Download template Excel
      </a>
      <label className="field">
        <span>File (.xlsx / .csv)</span>
        <input className="input-text" type="file" name="file" accept=".xlsx,.csv,text/csv" required />
      </label>
      <ul className="muted-small upload-hints">
        <li>
          <strong>Tanggal Mulai Blast</strong>: tanggal (mis. 05/12/2026 atau 5 Desember 2026), atau tulis &quot;All day&quot; untuk promo sebulan penuh.
        </li>
        <li>
          <strong>Produk</strong>: Gamamilk, Premium, Plus, Sereal, G&apos;Nait, Pheno Body. Beberapa produk dipisah koma, atau &quot;Semua&quot;.
        </li>
      </ul>
      <FormMessage state={state} />
      <SubmitButton pending="Mengupload...">Upload</SubmitButton>
    </form>
  );
}

// ================= Tabel isian jadwal promo (seperti spreadsheet) =================

type Col =
  | 'tanggal'
  | 'produk'
  | 'promo'
  | 'program'
  | 'peruntukan'
  | 'dataBulan'
  | 'keterangan'
  | 'jadwalDesain'
  | 'jumlahBonus'
  | 'sisaBonus'
  | 'valueCreation'
  | 'alamat'
  | 'box'
  | 'evaluasi';
type TextCol = Exclude<Col, 'produk' | 'valueCreation'>;
type Kind = 'tanggal' | 'produk' | 'area' | 'text' | 'num' | 'vc';

/** Urutan kolom = template upload (Tanggal ... Value Creation), lalu capaian & evaluasi; jadi copy dari sheet bisa langsung ditempel. */
const COLUMNS: { key: Col; label: string; className: string; kind: Kind; placeholder?: string; max?: number }[] = [
  { key: 'tanggal', label: 'Mulai Blast', className: 'col-ptgl sticky-2', kind: 'tanggal', placeholder: 'tgl / All day' },
  { key: 'produk', label: 'Produk', className: 'col-pproduk', kind: 'produk' },
  { key: 'promo', label: 'Jenis / Hadiah Promo', className: 'col-ppromo', kind: 'area', placeholder: 'Ketik promo...', max: 300 },
  { key: 'program', label: 'Program', className: 'col-pmid', kind: 'area', max: 200 },
  { key: 'peruntukan', label: 'Peruntukan', className: 'col-pwide', kind: 'area', max: 300 },
  { key: 'dataBulan', label: 'Data Bulan', className: 'col-pmid', kind: 'text', max: 100 },
  { key: 'keterangan', label: 'Keterangan', className: 'col-pwide', kind: 'area', max: 500 },
  { key: 'jadwalDesain', label: 'Jadwal Desain & CW', className: 'col-pmid', kind: 'area', max: 200 },
  { key: 'jumlahBonus', label: 'Jumlah Bonus', className: 'col-pnum', kind: 'num' },
  { key: 'sisaBonus', label: 'Sisa Bonus Bln Lalu', className: 'col-pnum', kind: 'num' },
  { key: 'valueCreation', label: 'Value Creation', className: 'col-pvc', kind: 'vc' },
  { key: 'alamat', label: 'Alamat', className: 'col-pnum', kind: 'num' },
  { key: 'box', label: 'Box', className: 'col-pnum', kind: 'num' },
  { key: 'evaluasi', label: 'Evaluasi', className: 'col-pwide', kind: 'area', max: 500 },
];
const BLANK_ROWS = 3;
const VC_SHORT: Record<string, string> = { 'Ekonomis/Moneter': 'Ekonomis', Fungsi: 'Fungsi', Sosial: 'Sosial', Psikologi: 'Psikologi' };

type RowState = 'idle' | 'dirty' | 'saving' | 'error';

type PromoRow = Record<TextCol, string> & {
  key: string;
  id: number | null;
  bulan: string;
  produk: JpProduct;
  valueCreation: string[];
  state: RowState;
  error: string;
};

let keySeq = 0;
const newKey = () => `p${Date.now().toString(36)}${(keySeq++).toString(36)}`;
const fmtInt = (v: string) => (v.trim() === '' ? '' : formatNumber(parseMoney(v)));
const tglText = (iso: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : 'All day');
/** Isian sel Mulai Blast -> "YYYY-MM-DD", '' (all day), atau null bila tidak terbaca. */
function readTanggal(raw: string, month: string): string | null {
  const s = raw.trim();
  if (/^(all ?day|sebulan|full|-)$/i.test(s)) return '';
  return parseSheetDate(s, month) ?? parseSheetDate(s.slice(0, 10));
}
const readVc = (raw: string) => VALUE_CREATION.filter((v) => raw.toLowerCase().includes(v.toLowerCase().split('/')[0].slice(0, 5)));

/**
 * Urutan tabel: promo hari ini paling atas, lalu yang akan datang (tanggal terdekat dulu), promo all day,
 * lalu yang sudah lewat (terbaru dulu). Dalam satu tanggal tetap urut produk seperti dari server.
 */
function sortFromToday(records: JadwalPromoRecord[], today: string): JadwalPromoRecord[] {
  const rank = (r: JadwalPromoRecord) => (r.tanggal === today ? 0 : !r.tanggal ? 2 : r.tanggal > today ? 1 : 3);
  return records
    .map((r, i) => ({ r, i }))
    .sort((a, b) => {
      const ra = rank(a.r);
      const rb = rank(b.r);
      if (ra !== rb) return ra - rb;
      if (a.r.tanggal !== b.r.tanggal) return (a.r.tanggal < b.r.tanggal ? -1 : 1) * (ra === 3 ? -1 : 1);
      return a.i - b.i;
    })
    .map(({ r }) => r);
}

const fromRecord = (r: JadwalPromoRecord): PromoRow => ({
  key: `id${r.id}`,
  id: r.id,
  bulan: r.bulan,
  tanggal: tglText(r.tanggal),
  produk: r.produk,
  promo: r.promo,
  program: r.program,
  peruntukan: r.peruntukan,
  dataBulan: r.dataBulan,
  keterangan: r.keterangan,
  jadwalDesain: r.jadwalDesain,
  jumlahBonus: r.jumlahBonus === null ? '' : formatNumber(r.jumlahBonus),
  sisaBonus: r.sisaBonus === null ? '' : formatNumber(r.sisaBonus),
  alamat: r.alamat ? formatNumber(r.alamat) : '',
  box: r.box ? formatNumber(r.box) : '',
  valueCreation: r.valueCreation,
  evaluasi: r.evaluasi,
  state: 'idle',
  error: '',
});

const blankRow = (month: string): PromoRow => ({
  key: newKey(),
  id: null,
  bulan: month,
  tanggal: '',
  produk: 'GM',
  promo: '',
  program: '',
  peruntukan: '',
  dataBulan: '',
  keterangan: '',
  jadwalDesain: '',
  jumlahBonus: '',
  sisaBonus: '',
  alamat: '',
  box: '',
  valueCreation: [],
  evaluasi: '',
  state: 'idle',
  error: '',
});

const TEXT_KEYS = COLUMNS.filter((c) => c.kind !== 'produk' && c.kind !== 'vc').map((c) => c.key as TextCol);
/** Baris kosong = belum disimpan dan belum ada isian selain tanggal / produk. */
const isBlank = (r: PromoRow) => !r.id && TEXT_KEYS.every((k) => k === 'tanggal' || !r[k].trim()) && !r.valueCreation.length;
const sameContent = (a: PromoRow, b: PromoRow) =>
  TEXT_KEYS.every((k) => a[k] === b[k]) && a.produk === b.produk && a.valueCreation.join('|') === b.valueCreation.join('|');

function withBlanks(rows: PromoRow[], month: string): PromoRow[] {
  let trailing = 0;
  for (let i = rows.length - 1; i >= 0 && isBlank(rows[i]); i--) trailing++;
  return trailing >= BLANK_ROWS ? rows : [...rows, ...Array.from({ length: BLANK_ROWS - trailing }, () => blankRow(month))];
}

function PromoSheet({
  month,
  records,
  produk,
  query,
  today,
  children,
}: {
  month: string;
  records: JadwalPromoRecord[];
  produk: Filter<JpProduct>;
  query: string;
  today: string;
  children?: React.ReactNode;
}) {
  const [rows, setRowsState] = useState<PromoRow[]>(() => stableKeys(withBlanks(records.map(fromRecord), month), 'p'));
  const rowsRef = useRef(rows);
  const setRows = (next: PromoRow[]) => {
    rowsRef.current = withBlanks(next, month);
    setRowsState(rowsRef.current);
  };
  const patch = (key: string, p: Partial<PromoRow>) => setRows(rowsRef.current.map((r) => (r.key === key ? { ...r, ...p } : r)));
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

  // Data terbaru dari server: baris yang sedang tidak diedit ikut diperbarui.
  useEffect(() => {
    const server = new Map(records.map((r) => [r.id, r]));
    const local = new Set<number>();
    const merged: PromoRow[] = [];
    for (const row of rowsRef.current) {
      if (row.id === null) {
        merged.push(row);
        continue;
      }
      local.add(row.id);
      const rec = server.get(row.id);
      if (row.state !== 'idle') merged.push(row);
      else if (rec) merged.push({ ...fromRecord(rec), key: row.key });
      // idle & tidak ada di server = dihapus orang lain / pindah bulan
    }
    const added = records.filter((r) => !local.has(r.id) && !deleted.current.has(r.id)).map(fromRecord);
    if (added.length) {
      const firstBlank = merged.findIndex((r) => r.id === null && isBlank(r));
      merged.splice(firstBlank === -1 ? merged.length : firstBlank, 0, ...added);
    }
    rowsRef.current = withBlanks(merged, month);
    setRowsState(rowsRef.current);
  }, [records, month]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (rowsRef.current.some((r) => r.state === 'dirty' || r.state === 'saving')) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  function edit(key: string, p: Partial<PromoRow>) {
    const row = rowsRef.current.find((r) => r.key === key);
    if (!row) return;
    let next: PromoRow = { ...row, ...p, state: 'dirty', error: '' };
    // Baris baru mulai diisi saat tabel disaring per produk: produknya ikut filter.
    if (isBlank(row) && !isBlank(next) && produk !== 'all' && !('produk' in p) && row.produk === 'GM') next = { ...next, produk };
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
    const tanggal = readTanggal(row.tanggal, row.bulan);
    if (!row.id && (!row.tanggal.trim() || !row.promo.trim())) {
      // Baris baru belum lengkap: tunggu sampai Mulai Blast & Promo terisi.
      patch(key, { error: !row.tanggal.trim() ? 'Isi Mulai Blast (tanggal, atau "All day") supaya baris ini tersimpan.' : 'Isi Jenis / Hadiah Promo supaya baris ini tersimpan.' });
      return;
    }
    if (tanggal === null) {
      patch(key, { state: 'error', error: 'Mulai Blast tidak terbaca. Contoh: 05/12/2026, 5 Des, 5, atau All day.' });
      return;
    }
    const sent = row;
    inflight.current.add(key);
    patch(key, { state: 'saving', error: '' });
    let result: { id?: number; error?: string };
    try {
      result = await withRetry(() =>
        savePromoRow({
          id: row.id,
          token: row.id ? undefined : tokenFor(key),
          bulan: row.bulan,
          tanggal,
          produk: row.produk,
          promo: row.promo,
          program: row.program,
          peruntukan: row.peruntukan,
          dataBulan: row.dataBulan,
          keterangan: row.keterangan,
          jadwalDesain: row.jadwalDesain,
          jumlahBonus: row.jumlahBonus,
          sisaBonus: row.sisaBonus,
          alamat: row.alamat,
          box: row.box,
          valueCreation: row.valueCreation,
          evaluasi: row.evaluasi,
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
    else
      patch(key, {
        id: result.id ?? now.id,
        tanggal: changed ? now.tanggal : tglText(tanggal),
        bulan: tanggal ? tanggal.slice(0, 7) : now.bulan,
        state: changed ? 'dirty' : 'idle',
        error: '',
      });
    if (again.current.delete(key) || changed) void save(key);
  }

  async function remove(row: PromoRow, ask = true) {
    if (row.id && ask && !confirm(`Hapus promo ${jpProductLabel(row.produk)}: ${row.promo.slice(0, 40)}?`)) return;
    setRows(rowsRef.current.filter((r) => r.key !== row.key));
    if (row.id) {
      deleted.current.add(row.id);
      try {
        await deletePromoRow(row.id);
      } catch {
        alert('Gagal menghapus. Muat ulang halaman lalu coba lagi.');
      }
    }
  }

  // Ctrl+Z / Ctrl+Y: kembalikan isian baris lalu simpan (baris baru yang jadi kosong lagi dihapus).
  const history = useUndo(gridRef, (key, vals) => {
    edit(key, vals as Partial<PromoRow>);
    const now = rowsRef.current.find((r) => r.key === key);
    if (!now) return;
    if (now.id && isBlank({ ...now, id: null })) void remove(now, false);
    else void save(key);
  });

  // ----- tampilan -----
  const todayText = tglText(today);
  const q = query.trim().toLowerCase();
  const matches = (r: PromoRow) =>
    (produk === 'all' || r.produk === produk) && (!q || `${r.promo} ${r.program} ${r.peruntukan} ${r.keterangan} ${r.evaluasi}`.toLowerCase().includes(q));
  // Baris kosong / yang sedang diedit tetap tampil walau tidak cocok filter, supaya tidak hilang saat diketik.
  const visible = rows.filter((r) => r.id === null || r.state !== 'idle' || matches(r));
  const savedCount = visible.filter((r) => r.id !== null).length;
  const unsaved = rows.filter((r) => r.state === 'dirty' || r.state === 'saving').length;
  const errors = rows.filter((r) => r.state === 'error').length;

  const focusCell = (rowIdx: number, colIdx: number) => {
    const el = gridRef.current?.querySelector<HTMLElement>(`[data-cell="${rowIdx}-${colIdx}"]`);
    el?.focus();
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) el.select();
  };

  function onKeyDown(e: KeyboardEvent<HTMLElement>, rowIdx: number, colIdx: number, key: string, col: Col) {
    const isSelect = e.currentTarget instanceof HTMLSelectElement;
    if (e.key === 'Enter' && !e.shiftKey && !e.altKey && !isSelect) {
      e.preventDefault();
      void save(key);
      focusCell(rowIdx + 1, colIdx);
    } else if (e.key === 'ArrowDown' && !isSelect) {
      e.preventDefault();
      focusCell(rowIdx + 1, colIdx);
    } else if (e.key === 'ArrowUp' && !isSelect) {
      e.preventDefault();
      focusCell(rowIdx - 1, colIdx);
    } else if (e.key === 'Escape' && col !== 'produk' && col !== 'valueCreation') {
      edit(key, { [col]: focusValue.current });
      (e.currentTarget as HTMLElement).blur();
    }
  }

  /** Tempel beberapa sel sekaligus dari Google Sheet / Excel: diisi mulai dari sel ini ke kanan & ke bawah. */
  function onPaste(e: ClipboardEvent<HTMLElement>, rowIdx: number, colIdx: number) {
    const text = e.clipboardData.getData('text/plain');
    if (!text.includes('\t') && !text.includes('\n')) return; // satu sel: tempel biasa
    e.preventDefault();
    const targetKeys = visible.map((r) => r.key);
    let work = [...rowsRef.current];
    const touched: string[] = [];
    let lineNo = 0;
    for (const line of text.replace(/\r?\n$/, '').split(/\r?\n/)) {
      const cells = splitSheetLine(line).map((x) => x.trim());
      if (!cells.some(Boolean)) continue;
      if (colIdx === 0 && /tanggal|mulai/i.test(cells[0])) continue; // baris judul
      const key = targetKeys[rowIdx + lineNo];
      let current = key ? work.find((r) => r.key === key) : undefined;
      if (!current) {
        current = blankRow(month);
        work.push(current);
      }
      const next: PromoRow = { ...current, state: 'dirty', error: '' };
      let extraProducts: JpProduct[] = [];
      cells.forEach((value, j) => {
        const col = COLUMNS[colIdx + j];
        if (!col) return;
        if (col.kind === 'produk') {
          const list = parseProducts(value);
          if (list.length) {
            next.produk = list[0];
            extraProducts = list.slice(1);
          }
        } else if (col.kind === 'vc') next.valueCreation = readVc(value);
        else if (col.kind === 'num') next[col.key as TextCol] = fmtInt(value);
        else if (col.kind === 'tanggal') {
          const iso = readTanggal(value, month);
          next.tanggal = iso === null ? value : tglText(iso);
        } else next[col.key as TextCol] = value.slice(0, col.max ?? 500);
      });
      history.record(next.key, current, next); // satu tempel = satu langkah Ctrl+Z
      work = work.map((r) => (r.key === next.key ? next : r));
      touched.push(next.key);
      // "Semua" / beberapa produk dalam satu sel = satu baris per produk.
      for (const p of extraProducts) {
        const copy: PromoRow = { ...next, key: newKey(), id: null, produk: p };
        const at = work.findIndex((r) => r.key === next.key);
        work.splice(at + 1, 0, copy);
        touched.push(copy.key);
        lineNo++;
      }
      lineNo++;
    }
    setRows(work);
    for (const k of touched) void save(k);
  }

  return (
    <section className="table-card">
      {children}
      <div className="table-toolbar sheet-toolbar">
        <span>
          <strong>Jadwal promo</strong>
          {produk !== 'all' && ` · ${jpProductLabel(produk)}`} · {savedCount} promo · langsung ketik di tabel, tersimpan otomatis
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
      </div>
      <div className="table-wrapper sheet-scroll">
        <table className="sheet-grid promo-sheet">
          <thead>
            <tr>
              <th className="col-no sticky-1">#</th>
              {COLUMNS.map((c) => (
                <th key={c.key} className={`${c.className}${c.kind === 'num' ? ' th-num' : ''}`} title={c.label}>
                  {c.label}
                </th>
              ))}
              <th className="col-pnum th-num" title="Box ÷ alamat">
                Up Sell
              </th>
              <th className="col-aksi" aria-label="Aksi" />
            </tr>
          </thead>
          <tbody ref={gridRef}>
            {visible.map((row, rowIdx) => {
              const blank = isBlank(row);
              const up = promoUpsell({ alamat: parseMoney(row.alamat), box: parseMoney(row.box) });
              return (
                <tr
                  key={row.key}
                  className={[blank ? 'is-blank' : '', row.state === 'error' ? 'is-error' : '', !blank && row.tanggal === todayText ? 'is-today' : '']
                    .filter(Boolean)
                    .join(' ') || undefined}
                  title={!blank && row.tanggal === todayText ? 'Promo hari ini' : undefined}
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
                  {COLUMNS.map((c, colIdx) => {
                    const common = {
                      'data-cell': `${rowIdx}-${colIdx}`,
                      'aria-label': `${c.label} baris ${rowIdx + 1}`,
                      onFocus: (e: { currentTarget: { value?: string } }) => {
                        focusValue.current = e.currentTarget.value ?? '';
                      },
                      onBlur: () => void save(row.key),
                      onKeyDown: (e: KeyboardEvent<HTMLElement>) => onKeyDown(e, rowIdx, colIdx, row.key, c.key),
                      onPaste: (e: ClipboardEvent<HTMLElement>) => onPaste(e, rowIdx, colIdx),
                    };
                    if (c.kind === 'produk')
                      return (
                        <td key={c.key} className={c.className}>
                          <select
                            {...common}
                            className="sheet-cell"
                            value={row.produk}
                            onChange={(e) => {
                              edit(row.key, { produk: e.currentTarget.value as JpProduct });
                              if (!blank) void save(row.key);
                            }}
                          >
                            {JP_PRODUCTS.map((p) => (
                              <option key={p.code} value={p.code}>
                                {p.label}
                              </option>
                            ))}
                          </select>
                        </td>
                      );
                    if (c.kind === 'vc')
                      return (
                        <td key={c.key} className={c.className}>
                          <div className="vc-chips">
                            {VALUE_CREATION.map((v, i) => {
                              const on = row.valueCreation.includes(v);
                              return (
                                <button
                                  key={v}
                                  type="button"
                                  className={`vc-chip${on ? ' on' : ''}`}
                                  title={v}
                                  aria-pressed={on}
                                  data-cell={i === 0 ? `${rowIdx}-${colIdx}` : undefined}
                                  onClick={() => {
                                    edit(row.key, { valueCreation: VALUE_CREATION.filter((x) => (x === v ? !on : row.valueCreation.includes(x))) });
                                    void save(row.key);
                                  }}
                                >
                                  {VC_SHORT[v] ?? v}
                                </button>
                              );
                            })}
                          </div>
                        </td>
                      );
                    const key = c.key as TextCol;
                    const props = {
                      ...common,
                      className: `sheet-cell${c.kind === 'num' ? ' num' : ''}${c.kind === 'tanggal' ? ' strong' : ''}`,
                      value: row[key],
                      placeholder: blank ? c.placeholder : c.kind === 'num' ? '-' : undefined,
                      maxLength: c.max ?? (c.kind === 'num' ? 12 : 30),
                      autoComplete: 'off',
                      spellCheck: false,
                      onChange: (e: { currentTarget: { value: string } }) =>
                        edit(row.key, { [key]: c.kind === 'num' ? fmtInt(e.currentTarget.value) : e.currentTarget.value }),
                    };
                    return (
                      <td key={c.key} className={c.className}>
                        {c.kind === 'area' ? <textarea {...props} rows={1} /> : <input {...props} inputMode={c.kind === 'num' ? 'numeric' : undefined} />}
                      </td>
                    );
                  })}
                  <td className="col-pnum sheet-ro num strong">{up === null ? '' : formatNumber(up, 2)}</td>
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
              <div key={r.key} className={`form-msg ${r.state === 'error' ? 'error' : 'info'}`}>
                Baris {i + 1}: {r.error}
              </div>
            ))}
        </div>
      )}
      <p className="sheet-help muted-small">
        Ketik langsung di sel, tersimpan otomatis begitu <strong>Mulai Blast</strong> & <strong>Jenis / Hadiah Promo</strong> terisi. Mulai Blast boleh
        ditulis 05/12/2026, 5 Des, cukup 5 (bulan ini), atau All day. Klik chip Value Creation untuk menyalakan / mematikan. <kbd>Enter</kbd> /{' '}
        <kbd>↓</kbd> pindah ke bawah, <kbd>Tab</kbd> ke kanan, <kbd>Esc</kbd> batalkan isian sel. Bisa copy beberapa baris dari Google Sheet / Excel
        (urutan kolom sama dengan template) lalu tempel di sel Mulai Blast; produk &quot;Semua&quot; otomatis jadi satu baris per produk.
      </p>
    </section>
  );
}

// ================= Mode Form (Tambah / Edit / Hapus) =================

/** Jadwal promo mode Form: tabel baca saja + form popup dari kolom yang sama, disimpan dengan server action yang sama. */
function PromoCrud({
  month,
  records,
  produk,
  query,
  toolbar,
}: {
  month: string;
  records: JadwalPromoRecord[];
  produk: Filter<JpProduct>;
  query: string;
  toolbar: React.ReactNode;
}) {
  const sheetRecords = records.map((r) => {
    const row = fromRecord(r);
    const values: SheetValues = { bulan: r.bulan, produk: row.produk, valueCreation: row.valueCreation.join(',') };
    for (const k of TEXT_KEYS) values[k] = row[k];
    return { id: r.id, values };
  });
  const columns: SheetColumn[] = COLUMNS.map((c): SheetColumn => {
    const base = { key: c.key, label: c.label, sticky: c.key === 'tanggal', max: c.max, placeholder: c.placeholder };
    if (c.kind === 'produk') return { ...base, width: 150, kind: 'select', options: JP_PRODUCTS.map((p) => ({ value: p.code, label: p.label })) };
    if (c.kind === 'vc') return { ...base, width: 190, kind: 'multi', options: VALUE_CREATION.map((v) => ({ value: v, label: VC_SHORT[v] ?? v })) };
    if (c.kind === 'num') return { ...base, width: 92, kind: 'num' };
    if (c.kind === 'tanggal') return { ...base, width: 112, kind: 'text', bold: true, placeholder: '05/12/2026 atau All day' };
    return { ...base, width: c.kind === 'area' ? 200 : 130, kind: c.kind === 'area' ? 'area' : 'text' };
  });
  columns.splice(columns.findIndex((c) => c.key === 'evaluasi'), 0, {
    key: 'upsell',
    label: 'Up Sell',
    width: 80,
    kind: 'calc',
    calc: (v) => {
      const up = promoUpsell({ alamat: parseMoney(v.alamat ?? ''), box: parseMoney(v.box ?? '') });
      return up === null ? '' : formatNumber(up, 2);
    },
  });
  const q = query.trim().toLowerCase();
  return (
    <SheetGrid
      name="promo"
      mode="crud"
      itemLabel="promo"
      toolbar={toolbar}
      records={sheetRecords}
      columns={columns}
      defaults={{ ...Object.fromEntries(TEXT_KEYS.map((k) => [k, ''])), bulan: month, produk: produk === 'all' ? 'GM' : produk, valueCreation: '' }}
      required={['tanggal', 'promo']}
      filter={(v) => (produk === 'all' || v.produk === produk) && (!q || `${v.promo} ${v.program} ${v.peruntukan} ${v.keterangan} ${v.evaluasi}`.toLowerCase().includes(q))}
      save={async (id, v) => {
        const tanggal = readTanggal(v.tanggal, v.bulan || month);
        if (tanggal === null) return { error: 'Mulai Blast tidak terbaca. Contoh: 05/12/2026, 5 Des, 5, atau All day.' };
        const r = await savePromoRow({
          id,
          token: v.__token,
          bulan: v.bulan || month,
          tanggal,
          produk: v.produk,
          promo: v.promo,
          program: v.program,
          peruntukan: v.peruntukan,
          dataBulan: v.dataBulan,
          keterangan: v.keterangan,
          jadwalDesain: v.jadwalDesain,
          jumlahBonus: v.jumlahBonus,
          sisaBonus: v.sisaBonus,
          alamat: v.alamat,
          box: v.box,
          valueCreation: v.valueCreation.split(',').filter(Boolean),
          evaluasi: v.evaluasi,
        });
        return r.error ? r : { id: r.id, values: { tanggal: tglText(tanggal), bulan: tanggal ? tanggal.slice(0, 7) : v.bulan || month } };
      }}
      remove={deletePromoRow}
      deleteLabel={(v) => `promo ${jpProductLabel(v.produk)}: ${v.promo.slice(0, 40)}`}
      title={
        <>
          <strong>Jadwal promo</strong>
          {produk !== 'all' && ` · ${jpProductLabel(produk)}`}
        </>
      }
      help="Mulai Blast boleh 05/12/2026, 5 Des, cukup 5 (bulan ini), atau All day. Satu baris = satu produk."
    />
  );
}
