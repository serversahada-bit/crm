'use client';

import { useActionState, useMemo, useState } from 'react';
import Form from 'next/form';
import { Download, Upload } from 'lucide-react';
import { deletePerformaRow, importPerformaSheet, savePerformaRow } from '@/app/(crm)/performa-blast/actions';
import { jpProductLabel } from '@/lib/jadwalPromoForm';
import {
  blastCpa,
  blastCr,
  blastUpsell,
  BlastValues,
  PB_PRODUCTS,
  PbProduct,
  PerformaRecord,
  RESULT_FIELDS,
  SPEND_FIELDS,
  sumBlastValues,
  totalSpend,
} from '@/lib/performaBlastForm';
import { parseMoney } from '@/lib/promoForm';
import { dateCell, pasteDate, readDateCell } from '@/lib/sheetCells';
import { formatNumber, formatPercent, formatRupiah } from '@/utils/formatters';
import { FormMessage, SubmitButton } from './AuthForms';
import { Modal } from './Modal';
import { SheetColumn, SheetGrid, SheetSaveResult, SheetValues } from './SheetGrid';

type Filter<T extends string> = 'all' | T;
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

/** Halaman performa blast CRM: rekap per produk + tabel harian yang langsung diisi seperti spreadsheet, impor dari sheet. */
export function PerformaBlastManager({ month, records, defaultTanggal }: { month: string; records: PerformaRecord[]; defaultTanggal: string }) {
  const [produk, setProduk] = useState<Filter<PbProduct>>('all');
  const [importOpen, setImportOpen] = useState(false);
  // Urut tanggal (lama -> baru) seperti sheet; baris baru diisi di bawah.
  const sheetRecords = useMemo(
    () =>
      [...records]
        .sort((a, b) => (a.tanggal === b.tanggal ? a.id - b.id : a.tanggal < b.tanggal ? -1 : 1))
        .map((r) => ({
          id: r.id,
          values: {
            tanggal: dateCell(r.tanggal),
            produk: r.produk,
            ...Object.fromEntries(FIELDS.map((f) => [f.key, r.values[f.key] ? formatNumber(r.values[f.key]) : ''])),
            catatan: r.catatan,
          },
        })),
    [records],
  );
  const rekap = PB_PRODUCTS.map((p) => {
    const list = records.filter((r) => r.produk === p.code);
    return { ...p, days: list.length, values: sumBlastValues(list.map((r) => r.values)) };
  }).filter((p) => p.days);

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
          </div>
        </div>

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

      <SheetGrid
        name="performa"
        records={sheetRecords}
        columns={COLUMNS}
        defaults={{ ...EMPTY, tanggal: dateCell(defaultTanggal), produk: produk === 'all' ? 'GM' : produk }}
        required={['tanggal']}
        save={(id, v) => saveRow(id, v, month)}
        remove={deletePerformaRow}
        deleteLabel={(v) => `performa blast ${jpProductLabel(v.produk)} ${v.tanggal}`}
        filter={(v) => produk === 'all' || v.produk === produk}
        title={
          <>
            <strong>Performa harian</strong>
            {produk !== 'all' && ` · ${jpProductLabel(produk)}`} · langsung ketik di tabel
          </>
        }
        footer={(rows) => {
          const t = sumBlastValues(rows.map(toBlastValues));
          return {
            ...Object.fromEntries(FIELDS.map((f) => [f.key, formatNumber(t[f.key])])),
            total: formatNumber(totalSpend(t)),
            cr: pct(blastCr(t)),
            upsell: ratio(blastUpsell(t)),
            cpa: pct(blastCpa(t)),
          };
        }}
        help="Satu baris = satu tanggal untuk satu produk; Total Spend, CR, Up Sell, dan CPA dihitung otomatis. Tanggal boleh 05/12/2026, 5 Des, atau cukup 5."
      />
      <Modal open={importOpen} onClose={() => setImportOpen(false)} title="Impor dari Google Sheet">
        {importOpen && <ImportPerformaForm defaultProduk={produk === 'all' ? 'GM' : produk} />}
      </Modal>
    </>
  );
}

// ================= Kolom tabel isian =================

const FIELDS = [...SPEND_FIELDS, ...RESULT_FIELDS];
const EMPTY: SheetValues = { tanggal: '', produk: 'GM', ...Object.fromEntries(FIELDS.map((f) => [f.key, ''])), catatan: '' };
const toBlastValues = (v: SheetValues) => Object.fromEntries(FIELDS.map((f) => [f.key, parseMoney(v[f.key] ?? '')])) as BlastValues;

const COLUMNS: SheetColumn[] = [
  { key: 'tanggal', label: 'Tanggal', width: 108, kind: 'text', sticky: true, bold: true, placeholder: 'tgl', max: 20, paste: pasteDate() },
  { key: 'produk', label: 'Produk', width: 150, kind: 'select', sticky: true, options: PB_PRODUCTS.map((p) => ({ value: p.code, label: p.label })) },
  ...SPEND_FIELDS.map((f): SheetColumn => ({ key: f.key, label: f.label, width: 104, kind: 'num' })),
  { key: 'total', label: 'Total Spend', width: 112, kind: 'calc', calc: (v) => formatNumber(totalSpend(toBlastValues(v))) },
  ...RESULT_FIELDS.filter((f) => f.key !== 'box' && f.key !== 'omset').map((f): SheetColumn => ({ key: f.key, label: f.label, width: 90, kind: 'num' })),
  { key: 'cr', label: 'CR', width: 76, kind: 'calc', calc: (v) => pct(blastCr(toBlastValues(v))) },
  { key: 'box', label: 'Box', width: 84, kind: 'num' },
  { key: 'upsell', label: 'Up Sell', width: 76, kind: 'calc', calc: (v) => ratio(blastUpsell(toBlastValues(v))) },
  { key: 'omset', label: 'Omset', width: 124, kind: 'num' },
  { key: 'cpa', label: 'CPA', width: 76, kind: 'calc', calc: (v) => pct(blastCpa(toBlastValues(v))) },
  { key: 'catatan', label: 'Catatan', width: 200, kind: 'area', max: 300 },
];

/** Ubah isian sel tanggal ke format form lalu simpan. Tanggal "5" memakai bulan yang sedang dibuka. */
async function saveRow(id: number | null, v: SheetValues, month: string): Promise<SheetSaveResult> {
  const tanggal = readDateCell(v.tanggal, month);
  if (!tanggal) return { error: 'Tanggal tidak terbaca. Contoh: 05/12/2026, 5 Des, atau 5.' };
  const result = await savePerformaRow(id, { ...v, tanggal });
  return result.error ? result : { ...result, values: { tanggal: dateCell(tanggal) } };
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
