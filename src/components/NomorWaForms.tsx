'use client';

import { useActionState, useRef, useState, useTransition } from 'react';
import Form from 'next/form';
import { ArrowDown, ArrowUp, Download, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { deleteNomorAction, importNomorSheet, loadNomorDay, saveNomorDay } from '@/app/(crm)/nomor-wa/actions';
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
import type { FormState } from '@/lib/userForm';
import { formatDate, formatNumber } from '@/utils/formatters';
import { FormMessage, SubmitButton } from './AuthForms';
import { Modal } from './Modal';

type Filter<T extends string> = 'all' | T;

function StatusPill({ status }: { status: NomorStatus }) {
  return <span className={`pill tone-${STATUS_TONE[status]}`}>{status}</span>;
}

const cell = (n: number) => (n ? formatNumber(n) : <span className="muted-small">-</span>);

/** Halaman CRUD status nomor WA: status terakhir per nomor, tabel harian, popup update harian, dan impor dari sheet. */
export function NomorWaManager({
  month,
  records,
  latest,
  defaultTanggal,
}: {
  month: string;
  records: NomorRecord[];
  latest: NomorRecord[];
  defaultTanggal: string;
}) {
  const [cs, setCs] = useState('all');
  const [nomor, setNomor] = useState('all');
  const [status, setStatus] = useState<Filter<NomorStatus>>('all');
  const [produk, setProduk] = useState<Filter<NomorProduct>>('all');
  const [newestFirst, setNewestFirst] = useState(true);
  const [editor, setEditor] = useState<{ tanggal: string; key: number } | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [flash, setFlash] = useState('');

  const shown = records.filter(
    (r) => (cs === 'all' || r.cs === cs) && (nomor === 'all' || r.nomor === nomor) && (status === 'all' || r.status === status) && (produk === 'all' || r.produk === produk),
  );
  const sorted = newestFirst ? [...shown].sort((a, b) => (a.tanggal === b.tanggal ? 0 : a.tanggal < b.tanggal ? 1 : -1)) : shown;
  const nomorOptions = [...new Set([...latest.map((r) => r.nomor), ...records.map((r) => r.nomor)])].sort();
  const latestShown = latest.filter((r) => (cs === 'all' || r.cs === cs) && (produk === 'all' || r.produk === produk));
  const csOptions = [...new Set([...latest.map((r) => r.cs), ...records.map((r) => r.cs)].filter(Boolean))].sort();

  const openEditor = (tanggal: string) => {
    setFlash('');
    setEditor({ tanggal, key: Date.now() });
  };

  return (
    <>
      <section className="table-card">
        <div className="filter-bar boxed promo-toolbar">
          <Form action="" className="filter-bar">
            <label className="field">
              <span>Bulan</span>
              <input
                className="input-text"
                type="month"
                name="bulan"
                defaultValue={month}
                required
                onChange={(e) => e.currentTarget.value && e.currentTarget.form?.requestSubmit()}
              />
            </label>
          </Form>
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
            <a className="btn-ghost" href={`/api/export/nomor-wa?bulan=${month}`}>
              <Download size={15} /> Export
            </a>
            <button type="button" className="btn-primary-gradient" onClick={() => openEditor(defaultTanggal)}>
              <Plus size={15} /> Update Status Harian
            </button>
          </div>
        </div>

        {flash && (
          <div className="promo-flash">
            <div className="form-msg ok" role="status">
              {flash}
            </div>
          </div>
        )}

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
                    Belum ada nomor yang dicatat. Klik <strong>Update Status Harian</strong> atau <strong>Impor</strong>.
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

      <section className="table-card">
        <div className="table-toolbar">
          <span>
            <strong>Status harian</strong>
            {nomor !== 'all' && ` · ${nomor}`} · {sorted.length} data
          </span>
          {nomor !== 'all' && (
            <button type="button" className="link" onClick={() => setNomor('all')}>
              Tampilkan semua nomor
            </button>
          )}
        </div>
        <div className="table-wrapper">
          <table className="data-table compact promo-table">
            <thead>
              <tr>
                <th aria-sort={newestFirst ? 'descending' : 'ascending'}>
                  <button type="button" className="th-sort" onClick={() => setNewestFirst((v) => !v)} title="Urutkan tanggal">
                    Tanggal {newestFirst ? <ArrowDown size={13} /> : <ArrowUp size={13} />}
                  </button>
                </th>
                <th>Nomor</th>
                <th>CS</th>
                <th>Status</th>
                <th>Produk</th>
                <th>Metode</th>
                <th>Jenis Data</th>
                <th>Jumlah</th>
                <th>Catatan</th>
                <th>Diubah</th>
                <th className="num">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {sorted.length === 0 && (
                <tr>
                  <td colSpan={11} className="empty">
                    Belum ada data yang cocok di bulan ini.
                  </td>
                </tr>
              )}
              {sorted.map((r) => {
                const label = `${r.nomor} tanggal ${formatDate(r.tanggal)}`;
                return (
                  <tr key={r.id}>
                    <td className="nowrap strong">{formatDate(r.tanggal)}</td>
                    <td className="nowrap">{r.nomor}</td>
                    <td className="nowrap">{r.cs || <span className="muted-small">-</span>}</td>
                    <td>
                      <StatusPill status={r.status} />
                    </td>
                    <td className="nowrap">{nomorProductLabel(r.produk)}</td>
                    <td>{r.metode || <span className="muted-small">-</span>}</td>
                    <td>{r.jenisData || <span className="muted-small">-</span>}</td>
                    <td>{r.jumlah || <span className="muted-small">-</span>}</td>
                    <td className="respon-text">{r.catatan || <span className="muted-small">-</span>}</td>
                    <td className="nowrap muted-small">
                      {r.by || '-'}
                      <div>
                        {formatDate(r.at.slice(0, 10))} {r.at.slice(11, 16)}
                      </div>
                    </td>
                    <td>
                      <div className="row-actions">
                        <button
                          type="button"
                          className="icon-link"
                          onClick={() => openEditor(r.tanggal)}
                          title="Edit status tanggal ini"
                          aria-label={`Edit status ${label}`}
                        >
                          <Pencil size={15} />
                        </button>
                        <form
                          action={deleteNomorAction}
                          onSubmit={(e) => {
                            if (!confirm(`Hapus status ${label}?`)) e.preventDefault();
                          }}
                        >
                          <input type="hidden" name="id" value={r.id} />
                          <button type="submit" className="icon-link danger" title="Hapus" aria-label={`Hapus status ${label}`}>
                            <Trash2 size={15} />
                          </button>
                        </form>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <Modal open={!!editor} onClose={() => setEditor(null)} title="Update Status Nomor Harian">
        {editor && (
          <DayForm
            key={editor.key}
            initialTanggal={editor.tanggal}
            initialDay={records.filter((r) => r.tanggal === editor.tanggal)}
            latest={latest}
            onCancel={() => setEditor(null)}
            onSaved={(msg) => {
              setEditor(null);
              setFlash(msg);
            }}
          />
        )}
      </Modal>
      <Modal open={importOpen} onClose={() => setImportOpen(false)} title="Impor dari Google Sheet">
        {importOpen && <ImportNomorForm defaultYear={Number(month.slice(0, 4))} />}
      </Modal>
    </>
  );
}

interface Row {
  nomor: string;
  cs: string;
  jumlah: string;
  status: NomorStatus;
  produk: NomorProduct;
  metode: string;
  jenis: string;
  catatan: string;
  pakai: boolean;
  saved: boolean; // sudah tersimpan untuk tanggal ini
  fixed: boolean; // nomor yang sudah dikenal: tidak bisa diketik ulang
}

const dayDiff = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;

/**
 * Baris isian satu tanggal: yang sudah tersimpan untuk tanggal itu, lalu nomor lain dengan status terakhirnya.
 * Nomor lain otomatis dicentang bila terakhir dicatat dalam 7 hari dari tanggal itu (nomor lama tidak ikut tercatat).
 */
function buildRows(tanggal: string, day: NomorRecord[], latest: NomorRecord[]): Row[] {
  const rows: Row[] = day.map((r) => ({ nomor: r.nomor, cs: r.cs, jumlah: r.jumlah, status: r.status, produk: r.produk, metode: r.metode, jenis: r.jenisData, catatan: r.catatan, pakai: true, saved: true, fixed: true }));
  for (const r of latest) {
    if (rows.some((x) => x.nomor === r.nomor)) continue;
    rows.push({ nomor: r.nomor, cs: r.cs, jumlah: '', status: r.status, produk: r.produk, metode: r.metode, jenis: r.jenisData, catatan: '', pakai: !day.length && dayDiff(r.tanggal, tanggal) <= 7, saved: false, fixed: true });
  }
  return rows;
}

const emptyRow = (): Row => ({ nomor: '', cs: '', jumlah: '', status: 'Aktif', produk: 'GM', metode: 'Manual', jenis: '', catatan: '', pakai: true, saved: false, fixed: false });

function DayForm({
  initialTanggal,
  initialDay,
  latest,
  onCancel,
  onSaved,
}: {
  initialTanggal: string;
  initialDay: NomorRecord[];
  latest: NomorRecord[];
  onCancel: () => void;
  onSaved: (msg: string) => void;
}) {
  const [tanggal, setTanggal] = useState(initialTanggal);
  const [rows, setRows] = useState<Row[]>(() => {
    const built = buildRows(initialTanggal, initialDay, latest);
    return built.length ? built : [emptyRow()];
  });
  const [loading, startLoading] = useTransition();
  const current = useRef(initialTanggal);
  const [state, action] = useActionState(async (prev: FormState, fd: FormData) => {
    const result = await saveNomorDay(prev, fd);
    if (result?.ok) onSaved(result.ok);
    return result;
  }, undefined);

  const changeTanggal = (v: string) => {
    setTanggal(v);
    current.current = v;
    if (!v) return;
    startLoading(async () => {
      const day = await loadNomorDay(v);
      if (current.current !== v) return; // tanggal sudah diganti lagi
      const built = buildRows(v, day, latest);
      setRows(built.length ? built : [emptyRow()]);
    });
  };
  const update = (i: number, patch: Partial<Row>) => setRows((prev) => prev.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const savedCount = rows.filter((r) => r.saved).length;

  return (
    <form action={action} className="auth-form">
      <input type="hidden" name="rows" value={rows.length} />
      <div className="form-row">
        <label className="field">
          <span>Tanggal</span>
          <input className="input-text" type="date" name="tanggal" value={tanggal} onChange={(e) => changeTanggal(e.currentTarget.value)} required />
        </label>
        <div className="field">
          <span>Keterangan</span>
          <div className="muted-small nomor-day-note">
            {loading
              ? 'Memuat data tanggal ini...'
              : savedCount
                ? `Tanggal ini sudah diisi (${savedCount} nomor). Perubahan akan menimpa.`
                : 'Belum diisi. Status diisi dari catatan terakhir tiap nomor.'}
          </div>
        </div>
      </div>

      <div className="nomor-rows">
        {rows.map((r, i) => (
          <div key={i} className={`nomor-row${r.pakai ? '' : ' off'}`}>
            <label className="check-field" title="Catat nomor ini di tanggal ini">
              <input type="checkbox" name={`pakai_${i}`} value="1" checked={r.pakai} onChange={(e) => update(i, { pakai: e.currentTarget.checked })} />
            </label>
            <input
              className="input-text"
              name={`nomor_${i}`}
              value={r.nomor}
              onChange={(e) => update(i, { nomor: e.currentTarget.value })}
              placeholder="628..."
              inputMode="tel"
              aria-label="Nomor WA"
              readOnly={r.fixed}
            />
            <select className="dropdown-select" name={`status_${i}`} value={r.status} onChange={(e) => update(i, { status: e.currentTarget.value as NomorStatus })} aria-label="Status">
              {NOMOR_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <select className="dropdown-select" name={`produk_${i}`} value={r.produk} onChange={(e) => update(i, { produk: e.currentTarget.value as NomorProduct })} aria-label="Produk">
              {NOMOR_PRODUCTS.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.label}
                </option>
              ))}
            </select>
            <div className="nomor-extra">
              <input className="input-text" name={`cs_${i}`} list="nomor-cs" value={r.cs} onChange={(e) => update(i, { cs: e.currentTarget.value })} placeholder="CS" aria-label="CS pemegang nomor" maxLength={100} />
              <input className="input-text" name={`metode_${i}`} list="nomor-metode" value={r.metode} onChange={(e) => update(i, { metode: e.currentTarget.value })} placeholder="Metode" aria-label="Metode" maxLength={50} />
              <input className="input-text" name={`jumlah_${i}`} value={r.jumlah} onChange={(e) => update(i, { jumlah: e.currentTarget.value })} placeholder="Jumlah (mis. 100 nomor)" aria-label="Jumlah" maxLength={100} />
              <input className="input-text" name={`jenis_${i}`} list="nomor-jenis" value={r.jenis} onChange={(e) => update(i, { jenis: e.currentTarget.value })} placeholder="Jenis data" aria-label="Jenis data" maxLength={100} />
              <input className="input-text" name={`catatan_${i}`} value={r.catatan} onChange={(e) => update(i, { catatan: e.currentTarget.value })} placeholder="Catatan (opsional)" aria-label="Catatan" maxLength={300} />
            </div>
          </div>
        ))}
        <datalist id="nomor-cs">
          {[...new Set(latest.map((x) => x.cs).filter(Boolean))].map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
        <datalist id="nomor-jenis">
          {JENIS_DATA_SUGGESTIONS.map((j) => (
            <option key={j} value={j} />
          ))}
        </datalist>
        <datalist id="nomor-metode">
          {METODE_SUGGESTIONS.map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
      </div>
      <button type="button" className="link" onClick={() => setRows((prev) => [...prev, emptyRow()])}>
        <Plus size={14} /> Tambah nomor baru
      </button>
      <p className="muted-small">Nomor yang tidak dicentang tidak dicatat di tanggal ini (bila sebelumnya sudah tercatat, akan dihapus).</p>

      <FormMessage state={state} />
      <div className="modal-actions">
        <button type="button" className="btn-ghost" onClick={onCancel}>
          Batal
        </button>
        <SubmitButton pending="Menyimpan...">Simpan</SubmitButton>
      </div>
    </form>
  );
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
