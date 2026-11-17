'use client';

import { useActionState, useRef, useState, useTransition } from 'react';
import Form from 'next/form';
import { ArrowDown, ArrowUp, Download, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { deletePromo, importPromoSheet, loadPromoDay, savePromo } from '@/app/(crm)/promo/actions';
import {
  emptyDay,
  emptyValues,
  parseMoney,
  PROMO_FIELDS,
  PROMO_PRODUCTS,
  PromoEntry,
  PromoField,
  PromoProduct,
  PromoRecord,
  PromoValues,
  sumValues,
  toEntry,
} from '@/lib/promoForm';
import type { FormState } from '@/lib/userForm';
import { formatDate, formatNumber, formatPercent } from '@/utils/formatters';
import { FormMessage, SubmitButton } from './AuthForms';
import { Modal } from './Modal';

const money = (n: number) => (n ? formatNumber(n) : '');
const cell = (n: number) => (n ? formatNumber(n) : <span className="muted-small">-</span>);
const ratio = (part: number, omset: number) => (omset > 0 && part > 0 ? formatPercent(part / omset, 2) : '');
const productLabel = (code: PromoProduct) => PROMO_PRODUCTS.find((p) => p.code === code)?.label ?? code;

type ProductFilter = 'all' | PromoProduct;

/** Produk berikutnya yang belum diisi pada tanggal tsb (urut sesuai daftar produk), atau null bila semua sudah. */
function nextUnfilled(entry: PromoEntry | null, after?: PromoProduct): PromoProduct | null {
  const codes = PROMO_PRODUCTS.map((p) => p.code);
  const start = after ? codes.indexOf(after) + 1 : 0;
  const ordered = [...codes.slice(start), ...codes.slice(0, start)];
  return ordered.find((c) => c !== after && !entry?.products.includes(c)) ?? null;
}

/** Halaman CRUD: satu baris per produk per tanggal, popup tambah/edit, dan popup impor. */
export function PromoManager({ month, records, defaultTanggal }: { month: string; records: PromoRecord[]; defaultTanggal: string }) {
  const [produk, setProduk] = useState<ProductFilter>('all');
  const [newestFirst, setNewestFirst] = useState(true);
  const [editor, setEditor] = useState<{ tanggal: string; produk: PromoProduct; entry: PromoEntry | null; key: number } | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [flash, setFlash] = useState('');

  const shown = records.filter((r) => produk === 'all' || r.produk === produk);
  // records urut tanggal naik lalu urutan produk; saat terbaru di atas, urutan produk dalam satu tanggal tetap
  const sorted = newestFirst ? [...shown].sort((a, b) => (a.tanggal === b.tanggal ? 0 : a.tanggal < b.tanggal ? 1 : -1)) : shown;
  const total = sumValues(shown.map((r) => r.values));
  const openEditor = (tanggal: string, code?: PromoProduct) => {
    const entry = records.some((r) => r.tanggal === tanggal) ? toEntry(tanggal, records) : null;
    setFlash('');
    setEditor({
      tanggal,
      produk: code ?? (produk !== 'all' ? produk : (nextUnfilled(entry) ?? PROMO_PRODUCTS[0].code)),
      entry,
      key: Date.now(),
    });
  };
  const cols = PROMO_FIELDS.length + 5;

  return (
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
          <select className="dropdown-select" value={produk} onChange={(e) => setProduk(e.currentTarget.value as ProductFilter)}>
            <option value="all">Semua produk</option>
            {PROMO_PRODUCTS.map((p) => (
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
          <a className="btn-ghost" href={`/api/export/promo?bulan=${month}`}>
            <Download size={15} /> Export
          </a>
          <button type="button" className="btn-primary-gradient" onClick={() => openEditor(defaultTanggal)}>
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
              {PROMO_FIELDS.map((f) => (
                <th key={f.key} className="num">
                  {f.label}
                </th>
              ))}
              <th className="num">% Voucher Ongkir</th>
              <th>Diubah</th>
              <th className="num">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {sorted.length === 0 && (
              <tr>
                <td colSpan={cols} className="empty">
                  Belum ada data{produk === 'all' ? '' : ` ${productLabel(produk)}`} bulan ini. Klik <strong>Tambah Data</strong> atau{' '}
                  <strong>Impor</strong> dari Google Sheet.
                </td>
              </tr>
            )}
            {sorted.map((r) => {
              const label = `${productLabel(r.produk)} ${formatDate(r.tanggal)}`;
              return (
                <tr key={`${r.tanggal}-${r.produk}`}>
                  <td className="nowrap strong">{formatDate(r.tanggal)}</td>
                  <td className="nowrap">{productLabel(r.produk)}</td>
                  <ValueCells v={r.values} />
                  <td className="num">{ratio(r.values.voucher_ongkir, r.values.omset)}</td>
                  <td className="nowrap muted-small">
                    {r.by || '-'}
                    <div>
                      {formatDate(r.at.slice(0, 10))} {r.at.slice(11, 16)}
                    </div>
                  </td>
                  <td>
                    <div className="row-actions">
                      <button type="button" className="icon-link" onClick={() => openEditor(r.tanggal, r.produk)} title="Edit" aria-label={`Edit data ${label}`}>
                        <Pencil size={15} />
                      </button>
                      <DeletePromoButton tanggal={r.tanggal} produk={r.produk} label={label} />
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
                <ValueCells v={total} />
                <td className="num">{ratio(total.voucher_ongkir, total.omset)}</td>
                <td colSpan={2} />
              </tr>
              <tr>
                <th colSpan={2}>% dari omset</th>
                {PROMO_FIELDS.map((f) => (
                  <td key={f.key} className="num">
                    {f.key === 'omset' ? '' : ratio(total[f.key], total.omset)}
                  </td>
                ))}
                <td colSpan={3} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      <Modal open={!!editor} onClose={() => setEditor(null)} title="Input Omset & Promo">
        {editor && (
          <PromoForm
            key={editor.key}
            initialTanggal={editor.tanggal}
            initialProduk={editor.produk}
            initialEntry={editor.entry}
            onCancel={() => setEditor(null)}
            onSaved={(msg) => {
              setEditor(null);
              setFlash(msg);
            }}
          />
        )}
      </Modal>
      <Modal open={importOpen} onClose={() => setImportOpen(false)} title="Impor dari Google Sheet">
        {importOpen && <ImportPromoForm />}
      </Modal>
    </section>
  );
}

function ValueCells({ v }: { v: PromoValues }) {
  return PROMO_FIELDS.map((f) => (
    <td key={f.key} className="num">
      {cell(v[f.key])}
    </td>
  ));
}

function toInputs(v: PromoValues): Record<PromoField, string> {
  return Object.fromEntries(PROMO_FIELDS.map((f) => [f.key, money(v[f.key])])) as Record<PromoField, string>;
}

/** Isian satu produk pada satu tanggal: pilih tanggal & produk, lalu 6 angka. */
function PromoForm({
  initialTanggal,
  initialProduk,
  initialEntry,
  onCancel,
  onSaved,
}: {
  initialTanggal: string;
  initialProduk: PromoProduct;
  initialEntry: PromoEntry | null;
  onCancel: () => void;
  onSaved: (msg: string) => void;
}) {
  const [tanggal, setTanggal] = useState(initialTanggal);
  const [produk, setProduk] = useState(initialProduk);
  const [entry, setEntry] = useState(initialEntry);
  const [values, setValues] = useState(() => toInputs(initialEntry?.products.includes(initialProduk) ? initialEntry.day[initialProduk] : emptyValues()));
  const [loading, startLoading] = useTransition();
  const latest = useRef(initialTanggal);
  const exists = !!entry?.products.includes(produk);

  /** Data yang sudah ada: tampilkan. Pindah dari data yang sudah ada ke yang kosong: kosongkan form. Selain itu isian dibiarkan. */
  const showValues = (nextEntry: PromoEntry | null, nextProduk: PromoProduct) => {
    if (nextEntry?.products.includes(nextProduk)) setValues(toInputs(nextEntry.day[nextProduk]));
    else if (exists) setValues(toInputs(emptyValues()));
  };

  const [state, action] = useActionState(async (prev: FormState, fd: FormData) => {
    const result = await savePromo(prev, fd);
    if (!result?.ok) return result;
    if (fd.get('lanjut') !== '1') {
      onSaved(result.ok);
      return result;
    }
    // Simpan & lanjut: tandai produk ini sudah terisi, lalu pindah ke produk berikutnya yang belum diisi.
    const saved: PromoEntry = entry ? { ...entry, products: [...entry.products] } : { tanggal, day: emptyDay(), products: [] };
    if (!saved.products.includes(produk)) saved.products.push(produk);
    saved.day = { ...saved.day, [produk]: Object.fromEntries(PROMO_FIELDS.map((f) => [f.key, parseMoney(values[f.key])])) as PromoValues };
    const next = nextUnfilled(saved, produk);
    if (!next) {
      onSaved(`${result.ok} Semua produk ${formatDate(tanggal)} sudah terisi.`);
      return result;
    }
    setEntry(saved);
    setProduk(next);
    setValues(toInputs(emptyValues()));
    return { ok: `${result.ok} Lanjut isi ${productLabel(next)}.` };
  }, undefined);

  const changeDate = (v: string) => {
    setTanggal(v);
    latest.current = v;
    if (!v) return;
    startLoading(async () => {
      const found = await loadPromoDay(v);
      if (latest.current !== v) return; // tanggal sudah diganti lagi
      showValues(found, produk);
      setEntry(found);
    });
  };

  const changeProduk = (code: PromoProduct) => {
    showValues(entry, code);
    setProduk(code);
  };

  const num = (f: PromoField) => parseMoney(values[f]);
  const omset = num('omset');

  return (
    <form action={action} className="auth-form">
      <div className="form-row">
        <label className="field">
          <span>Tanggal</span>
          <input className="input-text" type="date" name="tanggal" value={tanggal} required onChange={(e) => changeDate(e.currentTarget.value)} />
        </label>
        <label className="field">
          <span>Produk</span>
          <select className="dropdown-select" name="produk" value={produk} onChange={(e) => changeProduk(e.currentTarget.value as PromoProduct)}>
            {PROMO_PRODUCTS.map((p) => (
              <option key={p.code} value={p.code}>
                {p.label}
                {entry?.products.includes(p.code) ? ' ✓ sudah diisi' : ''}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div>
        <span className={`pill tone-${loading ? '' : exists ? 'info' : 'success'}`}>
          {loading ? 'Memeriksa...' : exists ? 'Sudah ada data, simpan untuk mengubah' : 'Data baru'}
        </span>
      </div>

      <div className="promo-fields">
        {PROMO_FIELDS.map((f) => (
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
                const v = money(parseMoney(e.currentTarget.value));
                setValues((prev) => ({ ...prev, [f.key]: v }));
              }}
            />
            {f.key !== 'omset' && ratio(num(f.key), omset) && <small className="muted-small">{ratio(num(f.key), omset)} dari omset</small>}
          </label>
        ))}
      </div>

      <FormMessage state={state} />
      <div className="modal-actions">
        <button type="button" className="btn-ghost" onClick={onCancel}>
          Batal
        </button>
        <button type="submit" name="lanjut" value="1" className="btn-ghost">
          Simpan & lanjut produk lain
        </button>
        <SubmitButton pending="Menyimpan...">{exists ? 'Simpan perubahan' : 'Simpan'}</SubmitButton>
      </div>
    </form>
  );
}

export function DeletePromoButton({ tanggal, produk, label }: { tanggal: string; produk?: PromoProduct; label: string }) {
  return (
    <form
      action={deletePromo}
      onSubmit={(e) => {
        if (!confirm(`Hapus data ${label}?`)) e.preventDefault();
      }}
    >
      <input type="hidden" name="tanggal" value={tanggal} />
      {produk && <input type="hidden" name="produk" value={produk} />}
      <button type="submit" className="icon-link danger" title="Hapus" aria-label={`Hapus data ${label}`}>
        <Trash2 size={15} />
      </button>
    </form>
  );
}

function ImportPromoForm() {
  const [state, action] = useActionState(importPromoSheet, undefined);
  return (
    <form action={action} className="auth-form" key={state?.ok}>
      <label className="field">
        <span>Tempel data dari Google Sheet</span>
        <textarea className="input-text promo-import" name="data" rows={8} required placeholder={'1/10/2026\tRp6.718.000\tRp505.000\t...'} />
      </label>
      <p className="muted-small">
        Blok baris data di sheet mulai dari kolom Tanggal sampai Cashback Gamamilk Sereal (kolom Total boleh ikut), lalu Ctrl+C dan
        tempel di sini. Baris judul, baris Total, dan tanggal yang semua angkanya 0 dilewati. Tanggal yang sudah ada akan ditimpa.
      </p>
      <FormMessage state={state} />
      <SubmitButton pending="Mengimpor...">Impor</SubmitButton>
    </form>
  );
}
