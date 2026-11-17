'use client';

import { useActionState, useState } from 'react';
import Form from 'next/form';
import { ArrowDown, ArrowUp, Download, Pencil, Plus, Trash2 } from 'lucide-react';
import { deleteProgresAction, saveProgres } from '@/app/(crm)/progres/actions';
import {
  conversionRate,
  emptyProgres,
  PROGRES_FIELDS,
  PROGRES_PRODUCTS,
  PROGRES_TEAMS,
  ProgresField,
  progresProductLabel,
  ProgresProduct,
  ProgresRecord,
  ProgresTeam,
  ProgresValues,
  sumProgres,
  upSell,
} from '@/lib/progresForm';
import { parseMoney } from '@/lib/promoForm';
import type { FormState } from '@/lib/userForm';
import { formatDate, formatNumber, formatPercent } from '@/utils/formatters';
import { FormMessage, SubmitButton } from './AuthForms';
import { Modal } from './Modal';

const num = (n: number) => (n ? formatNumber(n) : '');
const cell = (n: number) => (n ? formatNumber(n) : <span className="muted-small">-</span>);
const crText = (v: ProgresValues) => {
  const cr = conversionRate(v);
  return cr === null ? '' : formatPercent(cr, 2);
};
const upText = (v: ProgresValues) => {
  const up = upSell(v);
  return up === null ? '' : formatNumber(up, 2);
};

function ValueCells({ v }: { v: ProgresValues }) {
  return (
    <>
      {PROGRES_FIELDS.map((f) => (
        <td key={f.key} className="num">
          {cell(v[f.key])}
        </td>
      ))}
      <td className="num">{crText(v)}</td>
      <td className="num">{upText(v)}</td>
    </>
  );
}

type Filter<T extends string> = 'all' | T;

/** Halaman CRUD progres CS: rekap per CS, tabel per tanggal/CS/produk, dan popup tambah/edit. */
export function ProgresManager({
  month,
  records,
  names,
  defaultTanggal,
}: {
  month: string;
  records: ProgresRecord[];
  names: Record<ProgresTeam, string[]>;
  defaultTanggal: string;
}) {
  const [tim, setTim] = useState<Filter<ProgresTeam>>('all');
  const [nama, setNama] = useState('all');
  const [produk, setProduk] = useState<Filter<ProgresProduct>>('all');
  const [newestFirst, setNewestFirst] = useState(true);
  const [editor, setEditor] = useState<{ record: ProgresRecord | null; key: number } | null>(null);
  const [flash, setFlash] = useState('');

  // Rekap mengikuti filter tim & produk; tabel juga mengikuti filter nama.
  const scoped = records.filter((r) => (tim === 'all' || r.tim === tim) && (produk === 'all' || r.produk === produk));
  const shown = scoped.filter((r) => nama === 'all' || r.nama === nama);
  const sorted = newestFirst ? [...shown].sort((a, b) => (a.tanggal === b.tanggal ? 0 : a.tanggal < b.tanggal ? 1 : -1)) : shown;
  const total = sumProgres(shown.map((r) => r.values));

  const rekap = new Map<string, { tim: ProgresTeam; nama: string; values: ProgresValues }>();
  for (const r of scoped) {
    const key = `${r.tim}|${r.nama}`;
    let row = rekap.get(key);
    if (!row) rekap.set(key, (row = { tim: r.tim, nama: r.nama, values: emptyProgres() }));
    for (const f of PROGRES_FIELDS) row.values[f.key] += r.values[f.key];
  }
  const rekapRows = [...rekap.values()].sort((a, b) => (a.tim === b.tim ? a.nama.localeCompare(b.nama) : a.tim < b.tim ? 1 : -1));
  const nameOptions = [...new Set(records.filter((r) => tim === 'all' || r.tim === tim).map((r) => r.nama))].sort();

  const openEditor = (record: ProgresRecord | null) => {
    setFlash('');
    setEditor({ record, key: Date.now() });
  };
  const cols = PROGRES_FIELDS.length + 8;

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
            <span>Tim</span>
            <select
              className="dropdown-select"
              value={tim}
              onChange={(e) => {
                setTim(e.currentTarget.value as Filter<ProgresTeam>);
                setNama('all');
              }}
            >
              <option value="all">Semua tim</option>
              {PROGRES_TEAMS.map((t) => (
                <option key={t.code} value={t.code}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Nama CS</span>
            <select className="dropdown-select" value={nama} onChange={(e) => setNama(e.currentTarget.value)}>
              <option value="all">Semua CS</option>
              {nameOptions.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Produk</span>
            <select className="dropdown-select" value={produk} onChange={(e) => setProduk(e.currentTarget.value as Filter<ProgresProduct>)}>
              <option value="all">Semua produk</option>
              {PROGRES_PRODUCTS.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <div className="promo-toolbar-actions">
            <a className="btn-ghost" href={`/api/export/progres?bulan=${month}`}>
              <Download size={15} /> Export
            </a>
            <button type="button" className="btn-primary-gradient" onClick={() => openEditor(null)}>
              <Plus size={15} /> Tambah Progres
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
            <strong>Rekap per CS</strong>
            {produk !== 'all' && ` · ${progresProductLabel(produk)}`} · klik nama untuk melihat rinciannya
          </span>
        </div>
        <div className="table-wrapper">
          <table className="data-table compact promo-table">
            <thead>
              <tr>
                <th>Nama CS</th>
                <th>Tim</th>
                {PROGRES_FIELDS.map((f) => (
                  <th key={f.key} className="num">
                    {f.label}
                  </th>
                ))}
                <th className="num">CR</th>
                <th className="num">Up Sell</th>
              </tr>
            </thead>
            <tbody>
              {rekapRows.length === 0 && (
                <tr>
                  <td colSpan={7} className="empty">
                    Belum ada progres bulan ini.
                  </td>
                </tr>
              )}
              {rekapRows.map((r) => (
                <tr key={`${r.tim}|${r.nama}`} className={nama === r.nama ? 'row-highlight' : undefined}>
                  <td>
                    <button type="button" className="link strong" onClick={() => setNama(nama === r.nama ? 'all' : r.nama)}>
                      {r.nama}
                    </button>
                  </td>
                  <td>{r.tim}</td>
                  <ValueCells v={r.values} />
                </tr>
              ))}
            </tbody>
            {rekapRows.length > 0 && (
              <tfoot>
                <tr>
                  <th colSpan={2}>Total</th>
                  <ValueCells v={sumProgres(rekapRows.map((r) => r.values))} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

      <section className="table-card">
        <div className="table-toolbar">
          <span>
            <strong>Progres harian</strong>
            {nama !== 'all' && ` · ${nama}`} · {sorted.length} data
          </span>
          {nama !== 'all' && (
            <button type="button" className="link" onClick={() => setNama('all')}>
              Tampilkan semua CS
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
                <th>Tim</th>
                <th>Nama CS</th>
                <th>Produk</th>
                {PROGRES_FIELDS.map((f) => (
                  <th key={f.key} className="num">
                    {f.label}
                  </th>
                ))}
                <th className="num">CR</th>
                <th className="num">Up Sell</th>
                <th>Diubah</th>
                <th className="num">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {sorted.length === 0 && (
                <tr>
                  <td colSpan={cols} className="empty">
                    Belum ada data yang cocok. Klik <strong>Tambah Progres</strong> untuk mengisi.
                  </td>
                </tr>
              )}
              {sorted.map((r) => {
                const label = `${r.nama} - ${progresProductLabel(r.produk)} ${formatDate(r.tanggal)}`;
                return (
                  <tr key={r.id}>
                    <td className="nowrap strong">{formatDate(r.tanggal)}</td>
                    <td>{r.tim}</td>
                    <td className="nowrap">{r.nama}</td>
                    <td className="nowrap">{progresProductLabel(r.produk)}</td>
                    <ValueCells v={r.values} />
                    <td className="nowrap muted-small">
                      {r.by || '-'}
                      <div>
                        {formatDate(r.at.slice(0, 10))} {r.at.slice(11, 16)}
                      </div>
                    </td>
                    <td>
                      <div className="row-actions">
                        <button type="button" className="icon-link" onClick={() => openEditor(r)} title="Edit" aria-label={`Edit progres ${label}`}>
                          <Pencil size={15} />
                        </button>
                        <form
                          action={deleteProgresAction}
                          onSubmit={(e) => {
                            if (!confirm(`Hapus progres ${label}?`)) e.preventDefault();
                          }}
                        >
                          <input type="hidden" name="id" value={r.id} />
                          <button type="submit" className="icon-link danger" title="Hapus" aria-label={`Hapus progres ${label}`}>
                            <Trash2 size={15} />
                          </button>
                        </form>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {sorted.length > 0 && (
              <tfoot>
                <tr>
                  <th colSpan={4}>Total ({sorted.length} data)</th>
                  <ValueCells v={total} />
                  <td colSpan={2} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

      <Modal open={!!editor} onClose={() => setEditor(null)} title={editor?.record ? 'Edit Progres CS' : 'Tambah Progres CS'}>
        {editor && (
          <ProgresForm
            key={editor.key}
            record={editor.record}
            names={names}
            defaults={{ tanggal: defaultTanggal, tim: tim === 'all' ? 'CSO' : tim, nama: nama === 'all' ? '' : nama, produk: produk === 'all' ? 'GM' : produk }}
            onCancel={() => setEditor(null)}
            onSaved={(msg) => {
              setEditor(null);
              setFlash(msg);
            }}
          />
        )}
      </Modal>
    </>
  );
}

function toInputs(v: ProgresValues): Record<ProgresField, string> {
  return Object.fromEntries(PROGRES_FIELDS.map((f) => [f.key, num(v[f.key])])) as Record<ProgresField, string>;
}

/** Isian progres satu CS untuk satu produk. "Simpan & lanjut produk lain" pindah ke produk berikutnya tanpa menutup popup. */
function ProgresForm({
  record,
  names,
  defaults,
  onCancel,
  onSaved,
}: {
  record: ProgresRecord | null;
  names: Record<ProgresTeam, string[]>;
  defaults: { tanggal: string; tim: ProgresTeam; nama: string; produk: ProgresProduct };
  onCancel: () => void;
  onSaved: (msg: string) => void;
}) {
  const [tim, setTim] = useState<ProgresTeam>(record?.tim ?? defaults.tim);
  const [produk, setProduk] = useState<ProgresProduct>(record?.produk ?? defaults.produk);
  const [values, setValues] = useState(() => toInputs(record?.values ?? emptyProgres()));
  const [state, action] = useActionState(async (prev: FormState, fd: FormData) => {
    const result = await saveProgres(prev, fd);
    if (!result?.ok) return result;
    if (fd.get('lanjut') !== '1') {
      onSaved(result.ok);
      return result;
    }
    const codes = PROGRES_PRODUCTS.map((p) => p.code);
    const next = codes[(codes.indexOf(produk) + 1) % codes.length];
    setProduk(next);
    setValues(toInputs(emptyProgres()));
    return { ok: `${result.ok} Lanjut isi ${progresProductLabel(next)}.` };
  }, undefined);

  const parsed = Object.fromEntries(PROGRES_FIELDS.map((f) => [f.key, parseMoney(values[f.key])])) as ProgresValues;

  return (
    <form action={action} className="auth-form">
      {record && <input type="hidden" name="id" value={record.id} />}
      <div className="form-row">
        <label className="field">
          <span>Tanggal</span>
          <input className="input-text" type="date" name="tanggal" defaultValue={record?.tanggal ?? defaults.tanggal} required />
        </label>
        <label className="field">
          <span>Tim</span>
          <select className="dropdown-select" name="tim" value={tim} onChange={(e) => setTim(e.currentTarget.value as ProgresTeam)}>
            {PROGRES_TEAMS.map((t) => (
              <option key={t.code} value={t.code}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="form-row">
        <label className="field">
          <span>Nama CS</span>
          <input
            className="input-text"
            name="nama"
            list={`progres-names-${tim}`}
            defaultValue={record?.nama ?? defaults.nama}
            placeholder="mis. RATNA"
            autoComplete="off"
            required
          />
          <datalist id={`progres-names-${tim}`}>
            {names[tim].map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </label>
        <label className="field">
          <span>Produk</span>
          <select className="dropdown-select" name="produk" value={produk} onChange={(e) => setProduk(e.currentTarget.value as ProgresProduct)}>
            {PROGRES_PRODUCTS.map((p) => (
              <option key={p.code} value={p.code}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="promo-fields">
        {PROGRES_FIELDS.map((f) => (
          <label key={f.key} className="field">
            <span>
              {f.label}
              {f.key === 'leads' && tim === 'CRM' ? ' (opsional)' : ''}
            </span>
            <input
              className="input-text num"
              name={f.key}
              inputMode="numeric"
              autoComplete="off"
              placeholder="0"
              value={values[f.key]}
              onChange={(e) => {
                const v = num(parseMoney(e.currentTarget.value));
                setValues((prev) => ({ ...prev, [f.key]: v }));
              }}
            />
          </label>
        ))}
      </div>
      <div className="note">
        <span>
          CR: <strong>{crText(parsed) || '-'}</strong> · Up Sell: <strong>{upText(parsed) || '-'}</strong>
        </span>
      </div>

      <FormMessage state={state} />
      <div className="modal-actions">
        <button type="button" className="btn-ghost" onClick={onCancel}>
          Batal
        </button>
        {!record && (
          <button type="submit" name="lanjut" value="1" className="btn-ghost">
            Simpan & lanjut produk lain
          </button>
        )}
        <SubmitButton pending="Menyimpan...">{record ? 'Simpan perubahan' : 'Simpan'}</SubmitButton>
      </div>
    </form>
  );
}
