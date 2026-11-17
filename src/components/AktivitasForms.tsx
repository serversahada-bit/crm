'use client';

import { Fragment, useActionState, useState } from 'react';
import Form from 'next/form';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Download, Pencil, Plus, Search, Trash2, Upload } from 'lucide-react';
import { deleteAktivitasAction, importAktivitasSheet, saveAktivitas } from '@/app/(crm)/aktivitas/actions';
import {
  AKTIVITAS_STATUSES,
  AKTIVITAS_TONE,
  AktivitasRecord,
  AktivitasStatus,
  dotTime,
  POSISI_SUGGESTIONS,
  splitLinks,
} from '@/lib/aktivitasForm';
import type { FormState } from '@/lib/userForm';
import { formatDate, formatNumber } from '@/utils/formatters';
import { FormMessage, SubmitButton } from './AuthForms';
import { Modal } from './Modal';

type Person = { nama: string; posisi: string; terakhir: string };
type Filter<T extends string> = 'all' | T;

const cell = (n: number) => (n ? formatNumber(n) : <span className="muted-small">-</span>);
const jam = (mulai: string, selesai: string) => (mulai || selesai ? `${dotTime(mulai) || '?'} - ${dotTime(selesai) || '?'}` : '');

/** Remarks/feedback: teks biasa, link ditampilkan sebagai tautan pendek. */
function LinkedText({ text }: { text: string }) {
  if (!text) return <span className="muted-small">-</span>;
  return (
    <>
      {splitLinks(text).map((p, i) =>
        p.href ? (
          <a key={i} className="link" href={p.href} target="_blank" rel="noreferrer" title={p.href}>
            {linkLabel(p.href)}
          </a>
        ) : (
          <Fragment key={i}>{p.text}</Fragment>
        ),
      )}
    </>
  );
}

function linkLabel(href: string): string {
  if (/docs\.google\.com\/spreadsheets/.test(href)) return 'Google Sheet ↗';
  if (/docs\.google\.com\/document/.test(href)) return 'Google Doc ↗';
  if (/docs\.google\.com\/presentation/.test(href)) return 'Google Slides ↗';
  if (/drive\.google\.com/.test(href)) return 'Google Drive ↗';
  try {
    return `${new URL(href).hostname} ↗`;
  } catch {
    return 'link ↗';
  }
}

/** Halaman CRUD daily activity satu tanggal: rekap per orang, daftar yang belum mengisi, tabel aktivitas, popup tambah/edit, impor. */
export function AktivitasManager({
  tanggal,
  prevDay,
  nextDay,
  records,
  people,
}: {
  tanggal: string;
  prevDay: string;
  nextDay: string;
  records: AktivitasRecord[];
  people: Person[];
}) {
  const [nama, setNama] = useState('all');
  const [status, setStatus] = useState<Filter<AktivitasStatus>>('all');
  const [query, setQuery] = useState('');
  const [editor, setEditor] = useState<{ record: AktivitasRecord | null; nama: string; key: number } | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [flash, setFlash] = useState('');

  const q = query.trim().toLowerCase();
  const scoped = records.filter((r) => (status === 'all' || r.status === status) && (!q || `${r.aktivitas} ${r.remarks} ${r.feedback}`.toLowerCase().includes(q)));
  const shown = scoped.filter((r) => nama === 'all' || r.nama === nama);

  const byName = new Map<string, AktivitasRecord[]>();
  for (const r of scoped) byName.set(r.nama, [...(byName.get(r.nama) ?? []), r]);
  const rekap = [...byName.entries()].map(([n, list]) => {
    const count = Object.fromEntries(AKTIVITAS_STATUSES.map((s) => [s, list.filter((r) => r.status === s).length])) as Record<AktivitasStatus, number>;
    const starts = list.map((r) => r.mulai).filter(Boolean).sort();
    const ends = list.map((r) => r.selesai).filter(Boolean).sort();
    return { nama: n, posisi: list.find((r) => r.posisi)?.posisi ?? '', total: list.length, count, jam: jam(starts[0] ?? '', ends[ends.length - 1] ?? '') };
  });
  const filled = new Set(records.map((r) => r.nama));
  const missing = people.filter((p) => !filled.has(p.nama));
  const names = [...new Set([...records.map((r) => r.nama), ...people.map((p) => p.nama)])].sort();

  const openEditor = (record: AktivitasRecord | null, forName = '') => {
    setFlash('');
    setEditor({ record, nama: forName, key: Date.now() });
  };

  return (
    <>
      <section className="table-card">
        <div className="filter-bar boxed promo-toolbar">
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
          <label className="field">
            <span>Nama</span>
            <select className="dropdown-select" value={nama} onChange={(e) => setNama(e.currentTarget.value)}>
              <option value="all">Semua orang</option>
              {names.map((n) => (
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
            <button type="button" className="btn-ghost" onClick={() => setImportOpen(true)}>
              <Upload size={15} /> Impor
            </button>
            <a className="btn-ghost" href={`/api/export/aktivitas?bulan=${tanggal.slice(0, 7)}`} title="Export semua aktivitas bulan ini">
              <Download size={15} /> Export Bulan Ini
            </a>
            <button type="button" className="btn-primary-gradient" onClick={() => openEditor(null, nama === 'all' ? '' : nama)}>
              <Plus size={15} /> Tambah Aktivitas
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
            <strong>Rekap per orang · {formatDate(tanggal)}</strong> · klik nama untuk melihat aktivitasnya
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
                    <button type="button" className="link strong" onClick={() => setNama(nama === r.nama ? 'all' : r.nama)}>
                      {r.nama}
                    </button>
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
              <button key={p.nama} type="button" className="pill tone-warning" onClick={() => openEditor(null, p.nama)} title={`Tambah aktivitas ${p.nama}`}>
                {p.nama}
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="table-card">
        <div className="table-toolbar">
          <span>
            <strong>Aktivitas</strong>
            {nama !== 'all' && ` · ${nama}`} · {shown.length} data
          </span>
          {nama !== 'all' && (
            <button type="button" className="link" onClick={() => setNama('all')}>
              Tampilkan semua orang
            </button>
          )}
        </div>
        <div className="table-wrapper">
          <table className="data-table compact promo-table">
            <thead>
              <tr>
                <th>Nama</th>
                <th>Aktivitas</th>
                <th>Status</th>
                <th>Jam</th>
                <th>Remarks</th>
                <th>Feedback</th>
                <th className="num">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {shown.length === 0 && (
                <tr>
                  <td colSpan={7} className="empty">
                    Belum ada aktivitas yang cocok. Klik <strong>Tambah Aktivitas</strong> atau <strong>Impor</strong>.
                  </td>
                </tr>
              )}
              {shown.map((r) => {
                const label = `${r.nama}: ${r.aktivitas.slice(0, 40)}`;
                return (
                  <tr key={r.id}>
                    <td className="nowrap">
                      <strong>{r.nama}</strong>
                      {r.posisi && <div className="muted-small">{r.posisi}</div>}
                    </td>
                    <td className="respon-text">{r.aktivitas}</td>
                    <td>
                      <span className={`pill tone-${AKTIVITAS_TONE[r.status]}`}>{r.status}</span>
                    </td>
                    <td className="nowrap">{jam(r.mulai, r.selesai) || <span className="muted-small">-</span>}</td>
                    <td className="respon-text">
                      <LinkedText text={r.remarks} />
                    </td>
                    <td className="respon-text">
                      <LinkedText text={r.feedback} />
                    </td>
                    <td>
                      <div className="row-actions">
                        <button
                          type="button"
                          className="icon-link"
                          onClick={() => openEditor(r)}
                          title={`Edit · terakhir diubah ${r.by || '-'} ${formatDate(r.at.slice(0, 10))} ${r.at.slice(11, 16)}`}
                          aria-label={`Edit aktivitas ${label}`}
                        >
                          <Pencil size={15} />
                        </button>
                        <form
                          action={deleteAktivitasAction}
                          onSubmit={(e) => {
                            if (!confirm(`Hapus aktivitas ${label}?`)) e.preventDefault();
                          }}
                        >
                          <input type="hidden" name="id" value={r.id} />
                          <button type="submit" className="icon-link danger" title="Hapus" aria-label={`Hapus aktivitas ${label}`}>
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

      <Modal open={!!editor} onClose={() => setEditor(null)} title={editor?.record ? 'Edit Aktivitas' : 'Tambah Aktivitas'}>
        {editor && (
          <AktivitasForm
            key={editor.key}
            record={editor.record}
            defaults={{ tanggal, nama: editor.nama }}
            people={people}
            onCancel={() => setEditor(null)}
            onSaved={(msg) => {
              setEditor(null);
              setFlash(msg);
            }}
          />
        )}
      </Modal>
      <Modal open={importOpen} onClose={() => setImportOpen(false)} title="Impor dari Google Sheet">
        {importOpen && <ImportAktivitasForm tanggal={tanggal} />}
      </Modal>
    </>
  );
}

interface Sticky {
  tanggal: string;
  nama: string;
  posisi: string;
  mulai: string;
}

/** Isian satu aktivitas. "Simpan & tambah lagi" tetap memakai tanggal, nama & posisi; jam mulai diisi jam selesai sebelumnya. */
function AktivitasForm({
  record,
  defaults,
  people,
  onCancel,
  onSaved,
}: {
  record: AktivitasRecord | null;
  defaults: { tanggal: string; nama: string };
  people: Person[];
  onCancel: () => void;
  onSaved: (msg: string) => void;
}) {
  const posisiOf = (n: string) => people.find((p) => p.nama === n.trim().toUpperCase())?.posisi ?? '';
  const [sticky, setSticky] = useState<Sticky>(() =>
    record
      ? { tanggal: record.tanggal, nama: record.nama, posisi: record.posisi, mulai: record.mulai }
      : { tanggal: defaults.tanggal, nama: defaults.nama, posisi: posisiOf(defaults.nama), mulai: '' },
  );
  const [posisi, setPosisi] = useState(sticky.posisi);
  const [round, setRound] = useState(0); // naik setiap "tambah lagi" supaya isian lain kosong kembali
  const [state, action] = useActionState(async (prev: FormState, fd: FormData) => {
    const result = await saveAktivitas(prev, fd);
    if (!result?.ok) return result;
    if (fd.get('lanjut') !== '1') {
      onSaved(result.ok);
      return result;
    }
    const text = (name: string) => String(fd.get(name) ?? '');
    setSticky({ tanggal: text('tanggal'), nama: text('nama'), posisi: text('posisi'), mulai: text('selesai') });
    setRound((r) => r + 1);
    return { ok: `${result.ok} Silakan isi aktivitas berikutnya.` };
  }, undefined);

  return (
    <form action={action} className="auth-form">
      {record && <input type="hidden" name="id" value={record.id} />}
      <Fragment key={round}>
        <div className="form-row">
          <label className="field">
            <span>Tanggal</span>
            <input className="input-text" type="date" name="tanggal" defaultValue={sticky.tanggal} required />
          </label>
          <label className="field">
            <span>Nama</span>
            <input
              className="input-text"
              name="nama"
              list="aktivitas-nama"
              defaultValue={sticky.nama}
              placeholder="mis. AYU"
              autoComplete="off"
              maxLength={100}
              required
              onChange={(e) => {
                const p = posisiOf(e.currentTarget.value);
                if (p) setPosisi(p);
              }}
            />
            <datalist id="aktivitas-nama">
              {people.map((p) => (
                <option key={p.nama} value={p.nama} />
              ))}
            </datalist>
          </label>
        </div>
        <div className="form-row">
          <label className="field">
            <span>Posisi</span>
            <input
              className="input-text"
              name="posisi"
              list="aktivitas-posisi"
              value={posisi}
              onChange={(e) => setPosisi(e.currentTarget.value)}
              placeholder="mis. KOOR CRM"
              autoComplete="off"
              maxLength={50}
            />
            <datalist id="aktivitas-posisi">
              {POSISI_SUGGESTIONS.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          </label>
          <label className="field">
            <span>Status</span>
            <select className="dropdown-select" name="status" defaultValue={record?.status ?? 'Done'}>
              {AKTIVITAS_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="field">
          <span>Aktivitas</span>
          <textarea className="input-text" name="aktivitas" rows={2} maxLength={500} defaultValue={record?.aktivitas ?? ''} placeholder="mis. Evaluasi capaian tim" required />
        </label>
        <div className="form-row">
          <label className="field">
            <span>Jam Mulai</span>
            <input className="input-text" type="time" name="mulai" defaultValue={record?.mulai ?? sticky.mulai} />
          </label>
          <label className="field">
            <span>Jam Selesai</span>
            <input className="input-text" type="time" name="selesai" defaultValue={record?.selesai ?? ''} />
          </label>
        </div>
        <label className="field">
          <span>Remarks (link hasil pekerjaan / catatan)</span>
          <textarea className="input-text" name="remarks" rows={2} maxLength={1000} defaultValue={record?.remarks ?? ''} placeholder="https://docs.google.com/... atau catatan" />
        </label>
        <label className="field">
          <span>Feedback (opsional)</span>
          <textarea className="input-text" name="feedback" rows={2} maxLength={500} defaultValue={record?.feedback ?? ''} />
        </label>
      </Fragment>

      <FormMessage state={state} />
      <div className="modal-actions">
        <button type="button" className="btn-ghost" onClick={onCancel}>
          Batal
        </button>
        {!record && (
          <button type="submit" name="lanjut" value="1" className="btn-ghost">
            Simpan & tambah lagi
          </button>
        )}
        <SubmitButton pending="Menyimpan...">{record ? 'Simpan perubahan' : 'Simpan'}</SubmitButton>
      </div>
    </form>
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
