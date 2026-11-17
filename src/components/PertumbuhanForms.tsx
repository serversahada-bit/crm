'use client';

import { useActionState, useState } from 'react';
import Form from 'next/form';
import { Download, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { deletePertumbuhanAction, importPertumbuhanSheet, savePertumbuhan } from '@/app/(crm)/pertumbuhan-tim/actions';
import { parseNumber } from '@/lib/performaBlastForm';
import { BULAN_NAMES, bulanLabel, pctCapaian, pctPertumbuhan, PertumbuhanRecord } from '@/lib/pertumbuhanForm';
import type { FormState } from '@/lib/userForm';
import { formatNumber, formatPercent } from '@/utils/formatters';
import { FormMessage, SubmitButton } from './AuthForms';
import { Modal } from './Modal';

const n0 = (v: number | null) => (v === null ? <span className="muted-small">-</span> : formatNumber(v));
const n2 = (v: number | null) => (v === null ? <span className="muted-small">-</span> : formatNumber(v, 2));
const pctCell = (v: number | null, signed = false) =>
  v === null ? (
    <span className="muted-small">-</span>
  ) : (
    <span className={signed ? (v >= 0 ? 'text-up' : 'text-down') : undefined}>
      {signed && v > 0 ? '+' : ''}
      {formatPercent(v, 1)}
    </span>
  );
const avg = (list: (number | null)[]) => {
  const xs = list.filter((x): x is number => x !== null);
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
};
const sum = (list: (number | null)[]) => (list.some((x) => x !== null) ? list.reduce<number>((a, b) => a + (b ?? 0), 0) : null);

/** Halaman CRUD pertumbuhan tim: rekap tahunan per CS, tabel bulanan dengan % capaian & % pertumbuhan, popup, impor. */
export function PertumbuhanManager({ tahun, records }: { tahun: number; records: PertumbuhanRecord[] }) {
  const [cs, setCs] = useState('all');
  const [editor, setEditor] = useState<{ record: PertumbuhanRecord | null; key: number } | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [flash, setFlash] = useState('');

  const prevOf = (r: PertumbuhanRecord) =>
    records.find((x) => x.cs === r.cs && (r.bulan === 1 ? x.tahun === r.tahun - 1 && x.bulan === 12 : x.tahun === r.tahun && x.bulan === r.bulan - 1));
  const thisYear = records.filter((r) => r.tahun === tahun);
  const names = [...new Set(thisYear.map((r) => r.cs))].sort();
  const shown = thisYear.filter((r) => cs === 'all' || r.cs === cs);

  const rekap = names.map((name) => {
    const list = thisYear.filter((r) => r.cs === name);
    const last = list[list.length - 1];
    return {
      name,
      months: list.length,
      targetBox: sum(list.map((r) => r.targetBox)),
      capaianBox: sum(list.map((r) => r.capaianBox)),
      crRo0: avg(list.map((r) => r.crRo0)),
      crRo1: avg(list.map((r) => r.crRo1)),
      upselling: avg(list.map((r) => r.upselling)),
      last,
      lastGrowth: last ? pctPertumbuhan(last, prevOf(last)) : null,
    };
  });

  const openEditor = (record: PertumbuhanRecord | null) => {
    setFlash('');
    setEditor({ record, key: Date.now() });
  };

  return (
    <>
      <section className="table-card">
        <div className="filter-bar boxed promo-toolbar">
          <Form action="" className="filter-bar">
            <label className="field">
              <span>Tahun</span>
              <select className="dropdown-select" name="tahun" defaultValue={tahun} onChange={(e) => e.currentTarget.form?.requestSubmit()}>
                {Array.from({ length: 6 }, (_, i) => tahun + 1 - i).map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </label>
          </Form>
          <label className="field">
            <span>CS</span>
            <select className="dropdown-select" value={cs} onChange={(e) => setCs(e.currentTarget.value)}>
              <option value="all">Semua CS</option>
              {names.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <div className="promo-toolbar-actions">
            <button type="button" className="btn-ghost" onClick={() => setImportOpen(true)}>
              <Upload size={15} /> Impor
            </button>
            <a className="btn-ghost" href={`/api/export/pertumbuhan-tim?tahun=${tahun}`}>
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
            <strong>Rekap {tahun} per CS</strong> · % capaian = capaian box ÷ target box · CR & up selling rata-rata bulanan · klik nama untuk rinciannya
          </span>
        </div>
        <div className="table-wrapper">
          <table className="data-table compact promo-table">
            <thead>
              <tr>
                <th>CS</th>
                <th className="num">Bulan</th>
                <th className="num">Target Box</th>
                <th className="num">Capaian Box</th>
                <th className="num">% Capaian</th>
                <th className="num">Pertumbuhan Terakhir</th>
                <th className="num">CR RO 0</th>
                <th className="num">CR RO 1</th>
                <th className="num">Up Selling</th>
              </tr>
            </thead>
            <tbody>
              {rekap.length === 0 && (
                <tr>
                  <td colSpan={9} className="empty">
                    Belum ada data tahun {tahun}. Klik <strong>Tambah Data</strong> atau <strong>Impor</strong>.
                  </td>
                </tr>
              )}
              {rekap.map((r) => (
                <tr key={r.name} className={cs === r.name ? 'row-highlight' : undefined}>
                  <td>
                    <button type="button" className="link strong" onClick={() => setCs(cs === r.name ? 'all' : r.name)}>
                      {r.name}
                    </button>
                  </td>
                  <td className="num">{r.months}</td>
                  <td className="num">{n0(r.targetBox)}</td>
                  <td className="num">{n0(r.capaianBox)}</td>
                  <td className="num">{pctCell(pctCapaian(r))}</td>
                  <td className="num nowrap">
                    {pctCell(r.lastGrowth, true)}
                    {r.last && <div className="muted-small">{bulanLabel(r.last.bulan)}</div>}
                  </td>
                  <td className="num">{n2(r.crRo0)}</td>
                  <td className="num">{n2(r.crRo1)}</td>
                  <td className="num">{n2(r.upselling)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="table-card">
        <div className="table-toolbar">
          <span>
            <strong>Data bulanan</strong>
            {cs !== 'all' && ` · ${cs}`} · {shown.length} baris
          </span>
        </div>
        <div className="table-wrapper">
          <table className="data-table compact promo-table">
            <thead>
              <tr>
                <th>Bulan</th>
                <th>CS</th>
                <th className="num">Target Alamat</th>
                <th className="num">Target Box</th>
                <th className="num">Capaian Alamat</th>
                <th className="num">Capaian Box</th>
                <th className="num">% Capaian</th>
                <th className="num">% Pertumbuhan</th>
                <th className="num">CR RO 0</th>
                <th className="num">CR RO 1</th>
                <th className="num">Up Selling</th>
                <th className="num">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {shown.length === 0 && (
                <tr>
                  <td colSpan={12} className="empty">
                    Belum ada data.
                  </td>
                </tr>
              )}
              {shown.map((r) => {
                const label = `${r.cs} ${bulanLabel(r.bulan)} ${r.tahun}`;
                return (
                  <tr key={r.id}>
                    <td className="nowrap strong">
                      {bulanLabel(r.bulan)}
                      {r.catatan && <div className="muted-small">{r.catatan}</div>}
                    </td>
                    <td className="nowrap">{r.cs}</td>
                    <td className="num">{n0(r.targetAlamat)}</td>
                    <td className="num">{n0(r.targetBox)}</td>
                    <td className="num">{n0(r.capaianAlamat)}</td>
                    <td className="num">{n0(r.capaianBox)}</td>
                    <td className="num">{pctCell(pctCapaian(r))}</td>
                    <td className="num">{pctCell(pctPertumbuhan(r, prevOf(r)), true)}</td>
                    <td className="num">{n2(r.crRo0)}</td>
                    <td className="num">{n2(r.crRo1)}</td>
                    <td className="num">{n2(r.upselling)}</td>
                    <td>
                      <div className="row-actions">
                        <button type="button" className="icon-link" onClick={() => openEditor(r)} title="Edit" aria-label={`Edit ${label}`}>
                          <Pencil size={15} />
                        </button>
                        <form
                          action={deletePertumbuhanAction}
                          onSubmit={(e) => {
                            if (!confirm(`Hapus data ${label}?`)) e.preventDefault();
                          }}
                        >
                          <input type="hidden" name="id" value={r.id} />
                          <button type="submit" className="icon-link danger" title="Hapus" aria-label={`Hapus ${label}`}>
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

      <Modal open={!!editor} onClose={() => setEditor(null)} title={editor?.record ? 'Edit Pertumbuhan CS' : 'Tambah Pertumbuhan CS'}>
        {editor && (
          <PertumbuhanForm
            key={editor.key}
            record={editor.record}
            tahun={tahun}
            names={names}
            defaultCs={cs === 'all' ? '' : cs}
            onCancel={() => setEditor(null)}
            onSaved={(msg) => {
              setEditor(null);
              setFlash(msg);
            }}
          />
        )}
      </Modal>
      <Modal open={importOpen} onClose={() => setImportOpen(false)} title="Impor dari Google Sheet">
        {importOpen && <ImportPertumbuhanForm tahun={tahun} />}
      </Modal>
    </>
  );
}

function PertumbuhanForm({
  record,
  tahun,
  names,
  defaultCs,
  onCancel,
  onSaved,
}: {
  record: PertumbuhanRecord | null;
  tahun: number;
  names: string[];
  defaultCs: string;
  onCancel: () => void;
  onSaved: (msg: string) => void;
}) {
  const [targetBox, setTargetBox] = useState(record?.targetBox?.toString() ?? '');
  const [capaianBox, setCapaianBox] = useState(record?.capaianBox?.toString() ?? '');
  const [state, action] = useActionState(async (prev: FormState, fd: FormData) => {
    const result = await savePertumbuhan(prev, fd);
    if (result?.ok) onSaved(result.ok);
    return result;
  }, undefined);
  const capaian = pctCapaian({ targetBox: parseNumber(targetBox), capaianBox: parseNumber(capaianBox) });
  const numInput = (name: string, label: string, value: number | null | undefined, extra?: { value: string; set: (v: string) => void }) => (
    <label className="field">
      <span>{label}</span>
      {extra ? (
        <input className="input-text num" name={name} inputMode="decimal" autoComplete="off" placeholder="-" value={extra.value} onChange={(e) => extra.set(e.currentTarget.value)} />
      ) : (
        <input className="input-text num" name={name} inputMode="decimal" autoComplete="off" placeholder="-" defaultValue={value?.toString().replace('.', ',') ?? ''} />
      )}
    </label>
  );

  return (
    <form action={action} className="auth-form">
      {record && <input type="hidden" name="id" value={record.id} />}
      <div className="promo-fields">
        <label className="field">
          <span>Tahun</span>
          <input className="input-text" type="number" name="tahun" defaultValue={record?.tahun ?? tahun} min={2020} max={2100} required />
        </label>
        <label className="field">
          <span>Bulan</span>
          <select className="dropdown-select" name="bulan" defaultValue={record?.bulan ?? new Date().getMonth() + 1}>
            {BULAN_NAMES.map((b, i) => (
              <option key={b} value={i + 1}>
                {b}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>CS</span>
          <input className="input-text" name="cs" list="pertumbuhan-cs" defaultValue={record?.cs ?? defaultCs} placeholder="mis. SHERLY" autoComplete="off" maxLength={100} required />
          <datalist id="pertumbuhan-cs">
            {names.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </label>
      </div>
      <div className="promo-fields">
        {numInput('target_alamat', 'Target Alamat', record?.targetAlamat)}
        {numInput('target_box', 'Target Box', null, { value: targetBox, set: setTargetBox })}
        {numInput('capaian_alamat', 'Capaian Alamat', record?.capaianAlamat)}
        {numInput('capaian_box', 'Capaian Box', null, { value: capaianBox, set: setCapaianBox })}
        {numInput('cr_ro0', 'CR RO 0 (%)', record?.crRo0)}
        {numInput('cr_ro1', 'CR RO 1 (%)', record?.crRo1)}
        {numInput('upselling', 'Up Selling', record?.upselling)}
      </div>
      <div className="note">
        <span>
          % Capaian (box): <strong>{capaian === null ? '-' : formatPercent(capaian, 1)}</strong> · % pertumbuhan dihitung otomatis dari capaian box
          bulan sebelumnya.
        </span>
      </div>
      <label className="field">
        <span>Catatan (opsional)</span>
        <input className="input-text" name="catatan" maxLength={300} defaultValue={record?.catatan ?? ''} placeholder="mis. CR per produk: GM 23,6 / GMP 61,05" />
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

function ImportPertumbuhanForm({ tahun }: { tahun: number }) {
  const [state, action] = useActionState(importPertumbuhanSheet, undefined);
  return (
    <form action={action} className="auth-form" key={state?.ok}>
      <div className="form-row">
        <label className="field">
          <span>Nama CS (tab yang ditempel)</span>
          <input className="input-text" name="cs" placeholder="mis. SHERLY" maxLength={100} required />
        </label>
        <label className="field">
          <span>Tahun data</span>
          <input className="input-text" type="number" name="tahun" defaultValue={tahun} min={2020} max={2100} required />
        </label>
      </div>
      <label className="field">
        <span>Tempel data dari Google Sheet</span>
        <textarea className="input-text promo-import" name="data" rows={8} required placeholder={'Januari\t303\t2100\t497\t1999\t95,19%\t\t0\t77,78\t3,95'} />
      </label>
      <p className="muted-small">
        Buka tab milik satu CS, blok kolom Bulan sampai Up Selling (boleh termasuk judul & baris Total), lalu Ctrl+C dan tempel di sini. Kolom %
        dihitung ulang otomatis; baris tanpa nama bulan dilewati. Bulan yang sudah ada akan ditimpa.
      </p>
      <FormMessage state={state} />
      <SubmitButton pending="Mengimpor...">Impor</SubmitButton>
    </form>
  );
}
