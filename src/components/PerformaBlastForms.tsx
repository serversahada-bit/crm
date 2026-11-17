'use client';

import { useActionState, useState } from 'react';
import Form from 'next/form';
import { ArrowDown, ArrowUp, Download, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { deletePerformaAction, importPerformaSheet, savePerforma } from '@/app/(crm)/performa-blast/actions';
import { jpProductLabel } from '@/lib/jadwalPromoForm';
import {
  blastCpa,
  blastCr,
  blastUpsell,
  BlastValues,
  emptyBlastValues,
  PB_PRODUCTS,
  PbProduct,
  PerformaRecord,
  RESULT_FIELDS,
  SPEND_FIELDS,
  sumBlastValues,
  totalSpend,
} from '@/lib/performaBlastForm';
import { parseMoney } from '@/lib/promoForm';
import type { FormState } from '@/lib/userForm';
import { formatDate, formatNumber, formatPercent, formatRupiah } from '@/utils/formatters';
import { FormMessage, SubmitButton } from './AuthForms';
import { Modal } from './Modal';

type Filter<T extends string> = 'all' | T;
const num = (n: number) => (n ? formatNumber(n) : '');
const ratio = (v: number | null, digits = 2) => (v === null ? '' : formatNumber(v, digits));
const pct = (v: number | null) => (v === null ? '' : formatPercent(v, 2));
const spendDetail = (v: BlastValues) => SPEND_FIELDS.map((f) => `${f.label}: ${formatRupiah(v[f.key])}`).join('\n');

/** Kolom hasil & rasio yang sama untuk rekap, baris harian, dan total. */
function MetricCells({ v }: { v: BlastValues }) {
  return (
    <>
      <td className="num nowrap" title={spendDetail(v)}>
        {formatRupiah(totalSpend(v))}
      </td>
      <td className="num">{formatNumber(v.data)}</td>
      <td className="num">{formatNumber(v.closing)}</td>
      <td className="num">{pct(blastCr(v))}</td>
      <td className="num">{formatNumber(v.box)}</td>
      <td className="num">{ratio(blastUpsell(v))}</td>
      <td className="num nowrap">{formatRupiah(v.omset)}</td>
      <td className="num">{pct(blastCpa(v))}</td>
    </>
  );
}

const METRIC_HEADERS = ['Total Spend', 'Data', 'Closing', 'CR', 'Box', 'Up Sell', 'Omset', 'CPA'];

/** Halaman CRUD performa blast CRM: rekap per produk, tabel harian, popup tambah/edit, impor dari sheet. */
export function PerformaBlastManager({ month, records, defaultTanggal }: { month: string; records: PerformaRecord[]; defaultTanggal: string }) {
  const [produk, setProduk] = useState<Filter<PbProduct>>('all');
  const [newestFirst, setNewestFirst] = useState(true);
  const [editor, setEditor] = useState<{ record: PerformaRecord | null; key: number } | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [flash, setFlash] = useState('');

  const shown = records.filter((r) => produk === 'all' || r.produk === produk);
  const sorted = newestFirst ? [...shown].sort((a, b) => (a.tanggal === b.tanggal ? 0 : a.tanggal < b.tanggal ? 1 : -1)) : shown;
  const rekap = PB_PRODUCTS.map((p) => {
    const list = records.filter((r) => r.produk === p.code);
    return { ...p, days: list.length, values: sumBlastValues(list.map((r) => r.values)) };
  }).filter((p) => p.days);

  const openEditor = (record: PerformaRecord | null) => {
    setFlash('');
    setEditor({ record, key: Date.now() });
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
            <span>Produk</span>
            <select className="dropdown-select" value={produk} onChange={(e) => setProduk(e.currentTarget.value as Filter<PbProduct>)}>
              <option value="all">Semua produk</option>
              {PB_PRODUCTS.map((p) => (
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
            <a className="btn-ghost" href={`/api/export/performa-blast?bulan=${month}`}>
              <Download size={15} /> Export
            </a>
            <button type="button" className="btn-primary-gradient" onClick={() => openEditor(null)}>
              <Plus size={15} /> Tambah Data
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
            <strong>Rangkuman per produk</strong> · CR = closing ÷ data, Up Sell = box ÷ closing, CPA = total spend ÷ omset · arahkan kursor ke
            Total Spend untuk rinciannya
          </span>
        </div>
        <div className="table-wrapper">
          <table className="data-table compact promo-table">
            <thead>
              <tr>
                <th>Produk</th>
                <th className="num">Hari</th>
                {METRIC_HEADERS.map((h) => (
                  <th key={h} className="num">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rekap.length === 0 && (
                <tr>
                  <td colSpan={METRIC_HEADERS.length + 2} className="empty">
                    Belum ada data performa blast bulan ini.
                  </td>
                </tr>
              )}
              {rekap.map((p) => (
                <tr key={p.code} className={produk === p.code ? 'row-highlight' : undefined}>
                  <td>
                    <button type="button" className="link strong" onClick={() => setProduk(produk === p.code ? 'all' : p.code)}>
                      {p.label}
                    </button>
                  </td>
                  <td className="num">{p.days}</td>
                  <MetricCells v={p.values} />
                </tr>
              ))}
            </tbody>
            {rekap.length > 1 && (
              <tfoot>
                <tr>
                  <th>Total</th>
                  <td className="num">{new Set(records.map((r) => r.tanggal)).size}</td>
                  <MetricCells v={sumBlastValues(rekap.map((p) => p.values))} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

      <section className="table-card">
        <div className="table-toolbar">
          <span>
            <strong>Performa harian</strong>
            {produk !== 'all' && ` · ${jpProductLabel(produk)}`} · {sorted.length} data
          </span>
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
                <th>Produk</th>
                {METRIC_HEADERS.map((h) => (
                  <th key={h} className="num">
                    {h}
                  </th>
                ))}
                <th className="num">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {sorted.length === 0 && (
                <tr>
                  <td colSpan={METRIC_HEADERS.length + 3} className="empty">
                    Belum ada data. Klik <strong>Tambah Data</strong> atau <strong>Impor</strong>.
                  </td>
                </tr>
              )}
              {sorted.map((r) => {
                const label = `${jpProductLabel(r.produk)} ${formatDate(r.tanggal)}`;
                return (
                  <tr key={r.id}>
                    <td className="nowrap strong">
                      {formatDate(r.tanggal)}
                      {r.catatan && <div className="muted-small">{r.catatan}</div>}
                    </td>
                    <td className="nowrap">{jpProductLabel(r.produk)}</td>
                    <MetricCells v={r.values} />
                    <td>
                      <div className="row-actions">
                        <button type="button" className="icon-link" onClick={() => openEditor(r)} title="Edit" aria-label={`Edit performa ${label}`}>
                          <Pencil size={15} />
                        </button>
                        <form
                          action={deletePerformaAction}
                          onSubmit={(e) => {
                            if (!confirm(`Hapus performa blast ${label}?`)) e.preventDefault();
                          }}
                        >
                          <input type="hidden" name="id" value={r.id} />
                          <button type="submit" className="icon-link danger" title="Hapus" aria-label={`Hapus performa ${label}`}>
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
                  <th colSpan={2}>Total ({sorted.length} data)</th>
                  <MetricCells v={sumBlastValues(sorted.map((r) => r.values))} />
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

      <Modal open={!!editor} onClose={() => setEditor(null)} title={editor?.record ? 'Edit Performa Blast' : 'Tambah Performa Blast'}>
        {editor && (
          <PerformaForm
            key={editor.key}
            record={editor.record}
            defaults={{ tanggal: defaultTanggal, produk: produk === 'all' ? 'GM' : produk }}
            onCancel={() => setEditor(null)}
            onSaved={(msg) => {
              setEditor(null);
              setFlash(msg);
            }}
          />
        )}
      </Modal>
      <Modal open={importOpen} onClose={() => setImportOpen(false)} title="Impor dari Google Sheet">
        {importOpen && <ImportPerformaForm defaultProduk={produk === 'all' ? 'GM' : produk} />}
      </Modal>
    </>
  );
}

function PerformaForm({
  record,
  defaults,
  onCancel,
  onSaved,
}: {
  record: PerformaRecord | null;
  defaults: { tanggal: string; produk: PbProduct };
  onCancel: () => void;
  onSaved: (msg: string) => void;
}) {
  const fields = [...SPEND_FIELDS, ...RESULT_FIELDS];
  const [values, setValues] = useState(() => Object.fromEntries(fields.map((f) => [f.key, num((record?.values ?? emptyBlastValues())[f.key])])) as Record<keyof BlastValues, string>);
  const [state, action] = useActionState(async (prev: FormState, fd: FormData) => {
    const result = await savePerforma(prev, fd);
    if (result?.ok) onSaved(result.ok);
    return result;
  }, undefined);
  const parsed = Object.fromEntries(fields.map((f) => [f.key, parseMoney(values[f.key])])) as BlastValues;

  const input = (f: (typeof fields)[number]) => (
    <label key={f.key} className="field">
      <span>{f.label}</span>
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
  );

  return (
    <form action={action} className="auth-form">
      {record && <input type="hidden" name="id" value={record.id} />}
      <div className="form-row">
        <label className="field">
          <span>Tanggal</span>
          <input className="input-text" type="date" name="tanggal" defaultValue={record?.tanggal ?? defaults.tanggal} required />
        </label>
        <label className="field">
          <span>Produk</span>
          <select className="dropdown-select" name="produk" defaultValue={record?.produk ?? defaults.produk}>
            {PB_PRODUCTS.map((p) => (
              <option key={p.code} value={p.code}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="field">
        <span>Spend marketing (Rp)</span>
      </div>
      <div className="promo-fields">{SPEND_FIELDS.map(input)}</div>
      <div className="field">
        <span>Hasil blast</span>
      </div>
      <div className="promo-fields">{RESULT_FIELDS.map(input)}</div>
      <div className="note">
        <span>
          Total spend: <strong>{formatRupiah(totalSpend(parsed))}</strong> · CR: <strong>{pct(blastCr(parsed)) || '-'}</strong> · Up sell:{' '}
          <strong>{ratio(blastUpsell(parsed)) || '-'}</strong> · CPA: <strong>{pct(blastCpa(parsed)) || '-'}</strong>
        </span>
      </div>
      <label className="field">
        <span>Catatan (opsional)</span>
        <input className="input-text" name="catatan" maxLength={300} defaultValue={record?.catatan ?? ''} />
      </label>

      <FormMessage state={state} />
      <div className="modal-actions">
        <button type="button" className="btn-ghost" onClick={onCancel}>
          Batal
        </button>
        <SubmitButton pending="Menyimpan...">{record ? 'Simpan perubahan' : 'Simpan'}</SubmitButton>
      </div>
    </form>
  );
}

function ImportPerformaForm({ defaultProduk }: { defaultProduk: PbProduct }) {
  const [state, action] = useActionState(importPerformaSheet, undefined);
  return (
    <form action={action} className="auth-form" key={state?.ok}>
      <label className="field">
        <span>Produk</span>
        <select className="dropdown-select" name="produk" defaultValue={defaultProduk}>
          {PB_PRODUCTS.map((p) => (
            <option key={p.code} value={p.code}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Tempel data dari Google Sheet</span>
        <textarea className="input-text promo-import" name="data" rows={8} required placeholder={'1/9/2026\t208.119\t683.600\t30.000\t10.000\t0\t931.719\t349\t30\t...'} />
      </label>
      <p className="muted-small">
        Di tab PERFORMA BLAST CRM, blok kolom TANGGAL sampai CPA (boleh termasuk baris judul), lalu Ctrl+C dan tempel di sini. Kolom TOTAL, CR,
        UPSELL, dan CPA dihitung ulang otomatis. Tanggal + produk yang sudah ada akan ditimpa.
      </p>
      <FormMessage state={state} />
      <SubmitButton pending="Mengimpor...">Impor</SubmitButton>
    </form>
  );
}
