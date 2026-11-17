'use client';

import { useActionState, useState } from 'react';
import Form from 'next/form';
import { ArrowDown, ArrowUp, Download, Pencil, Plus, Search, Trash2, Upload } from 'lucide-react';
import { deleteBiayaAction, importBiayaSheet, saveBiaya } from '@/app/(crm)/biaya-crm/actions';
import { BIAYA_FIELDS, BiayaField, BiayaRecord, biayaTotal, BiayaValues, emptyBiaya, ONGKIR_SHARE, ongkirShare } from '@/lib/biayaCrmForm';
import { parseMoney } from '@/lib/promoForm';
import type { FormState } from '@/lib/userForm';
import { formatDate, formatNumber, formatPercent } from '@/utils/formatters';
import { FormMessage, SubmitButton } from './AuthForms';
import { Modal } from './Modal';

const money = (n: number) => (n ? formatNumber(n) : '');
const cell = (n: number) => (n ? formatNumber(n) : <span className="muted-small">-</span>);
const SHARE_LABEL = `${formatPercent(ONGKIR_SHARE, 0)} Ongkir`;

function sumBiaya(list: BiayaValues[]): BiayaValues {
  const total = emptyBiaya();
  for (const v of list) for (const f of BIAYA_FIELDS) total[f.key] += v[f.key];
  return total;
}

/** Halaman CRUD biaya CRM: satu baris per item biaya, popup tambah/edit, dan popup impor. */
export function BiayaManager({ month, records, defaultTanggal }: { month: string; records: BiayaRecord[]; defaultTanggal: string }) {
  const [q, setQ] = useState('');
  const [newestFirst, setNewestFirst] = useState(true);
  const [editor, setEditor] = useState<{ record: BiayaRecord | null; key: number } | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [flash, setFlash] = useState('');

  const needle = q.trim().toLowerCase();
  const shown = records.filter((r) => !needle || r.keterangan.toLowerCase().includes(needle));
  // records urut tanggal naik lalu urutan input; saat terbaru di atas, urutan dalam satu tanggal tetap
  const sorted = newestFirst ? [...shown].sort((a, b) => (a.tanggal === b.tanggal ? 0 : a.tanggal < b.tanggal ? 1 : -1)) : shown;
  const total = sumBiaya(shown.map((r) => r.values));
  const openEditor = (record: BiayaRecord | null) => {
    setFlash('');
    setEditor({ record, key: Date.now() });
  };
  const cols = BIAYA_FIELDS.length + 6;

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
          <span>Cari keterangan</span>
          <div className="input-icon">
            <Search size={15} />
            <input className="input-text" value={q} onChange={(e) => setQ(e.currentTarget.value)} placeholder="mis. Mekari, flyer..." />
          </div>
        </label>
        <div className="promo-toolbar-actions">
          <button type="button" className="btn-ghost" onClick={() => setImportOpen(true)}>
            <Upload size={15} /> Impor
          </button>
          <a className="btn-ghost" href={`/api/export/biaya-crm?bulan=${month}`}>
            <Download size={15} /> Export
          </a>
          <button type="button" className="btn-primary-gradient" onClick={() => openEditor(null)}>
            <Plus size={15} /> Tambah Biaya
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
              <th>Keterangan</th>
              {BIAYA_FIELDS.map((f) => (
                <th key={f.key} className="num">
                  {f.label}
                </th>
              ))}
              <th className="num">{SHARE_LABEL}</th>
              <th className="num">Total</th>
              <th>Diubah</th>
              <th className="num">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {sorted.length === 0 && (
              <tr>
                <td colSpan={cols} className="empty">
                  {needle ? 'Tidak ada biaya yang cocok.' : 'Belum ada biaya bulan ini.'} Klik <strong>Tambah Biaya</strong> atau{' '}
                  <strong>Impor</strong> dari Google Sheet.
                </td>
              </tr>
            )}
            {sorted.map((r) => {
              const label = `${formatDate(r.tanggal)}${r.keterangan ? ` (${r.keterangan})` : ''}`;
              return (
                <tr key={r.id}>
                  <td className="nowrap strong">{formatDate(r.tanggal)}</td>
                  <td>{r.keterangan || <span className="muted-small">-</span>}</td>
                  {BIAYA_FIELDS.map((f) => (
                    <td key={f.key} className="num">
                      {cell(r.values[f.key])}
                    </td>
                  ))}
                  <td className="num">{cell(ongkirShare(r.values))}</td>
                  <td className="num strong">{cell(biayaTotal(r.values))}</td>
                  <td className="nowrap muted-small">
                    {r.by || '-'}
                    <div>
                      {formatDate(r.at.slice(0, 10))} {r.at.slice(11, 16)}
                    </div>
                  </td>
                  <td>
                    <div className="row-actions">
                      <button type="button" className="icon-link" onClick={() => openEditor(r)} title="Edit" aria-label={`Edit biaya ${label}`}>
                        <Pencil size={15} />
                      </button>
                      <form
                        action={deleteBiayaAction}
                        onSubmit={(e) => {
                          if (!confirm(`Hapus biaya ${label}?`)) e.preventDefault();
                        }}
                      >
                        <input type="hidden" name="id" value={r.id} />
                        <button type="submit" className="icon-link danger" title="Hapus" aria-label={`Hapus biaya ${label}`}>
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
                {BIAYA_FIELDS.map((f) => (
                  <td key={f.key} className="num">
                    {cell(total[f.key])}
                  </td>
                ))}
                <td className="num">{cell(ongkirShare(total))}</td>
                <td className="num">{cell(biayaTotal(total))}</td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      <Modal open={!!editor} onClose={() => setEditor(null)} title={editor?.record ? 'Edit Biaya CRM' : 'Tambah Biaya CRM'}>
        {editor && (
          <BiayaForm
            key={editor.key}
            record={editor.record}
            defaultTanggal={defaultTanggal}
            onCancel={() => setEditor(null)}
            onSaved={(msg) => {
              setEditor(null);
              setFlash(msg);
            }}
          />
        )}
      </Modal>
      <Modal open={importOpen} onClose={() => setImportOpen(false)} title="Impor dari Google Sheet">
        {importOpen && <ImportBiayaForm month={month} />}
      </Modal>
    </section>
  );
}

function toInputs(v: BiayaValues): Record<BiayaField, string> {
  return Object.fromEntries(BIAYA_FIELDS.map((f) => [f.key, money(v[f.key])])) as Record<BiayaField, string>;
}

/** Isian satu item biaya. "Simpan & tambah lagi" mengosongkan form tanpa menutup popup. */
function BiayaForm({
  record,
  defaultTanggal,
  onCancel,
  onSaved,
}: {
  record: BiayaRecord | null;
  defaultTanggal: string;
  onCancel: () => void;
  onSaved: (msg: string) => void;
}) {
  const [values, setValues] = useState(() => toInputs(record?.values ?? emptyBiaya()));
  const [keterangan, setKeterangan] = useState(record?.keterangan ?? '');
  const [state, action] = useActionState(async (prev: FormState, fd: FormData) => {
    const result = await saveBiaya(prev, fd);
    if (!result?.ok) return result;
    if (fd.get('lanjut') !== '1') {
      onSaved(result.ok);
      return result;
    }
    setKeterangan('');
    setValues(toInputs(emptyBiaya()));
    return { ok: `${result.ok} Silakan isi biaya berikutnya.` };
  }, undefined);

  const parsed = Object.fromEntries(BIAYA_FIELDS.map((f) => [f.key, parseMoney(values[f.key])])) as BiayaValues;

  return (
    <form action={action} className="auth-form">
      {record && <input type="hidden" name="id" value={record.id} />}
      <div className="form-row">
        <label className="field">
          <span>Tanggal</span>
          <input className="input-text" type="date" name="tanggal" defaultValue={record?.tanggal ?? defaultTanggal} required />
        </label>
        <label className="field">
          <span>Keterangan</span>
          <input
            className="input-text"
            name="keterangan"
            maxLength={200}
            placeholder="mis. Biaya chat Mekari"
            value={keterangan}
            onChange={(e) => setKeterangan(e.currentTarget.value)}
          />
        </label>
      </div>

      <div className="promo-fields">
        {BIAYA_FIELDS.map((f) => (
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
            {f.key === 'ongkir' && parsed.ongkir > 0 && (
              <small className="muted-small">
                {SHARE_LABEL}: {formatNumber(ongkirShare(parsed))}
              </small>
            )}
          </label>
        ))}
      </div>
      <div className="note">
        <span>
          Total biaya: <strong>Rp {formatNumber(biayaTotal(parsed))}</strong>
        </span>
      </div>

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

function ImportBiayaForm({ month }: { month: string }) {
  const [state, action] = useActionState(importBiayaSheet, undefined);
  return (
    <form action={action} className="auth-form" key={state?.ok}>
      <input type="hidden" name="bulan" value={month} />
      <label className="field">
        <span>Tempel data dari Google Sheet</span>
        <textarea className="input-text promo-import" name="data" rows={8} required placeholder={'4\tdrive bidara\tRp35.520\t\tRp839.000\t...'} />
      </label>
      <p className="muted-small">
        Blok baris data di sheet mulai dari kolom Tanggal sampai Ongkir (kolom 60% dan Total boleh ikut), lalu Ctrl+C dan tempel di
        sini. Tanggal berupa angka hari dianggap bulan yang sedang dipilih. Baris judul, baris Total, dan baris yang semua angkanya 0
        dilewati. Biaya pada tanggal yang ada di data impor akan diganti.
      </p>
      <FormMessage state={state} />
      <SubmitButton pending="Mengimpor...">Impor</SubmitButton>
    </form>
  );
}
