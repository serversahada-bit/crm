'use client';

import { useActionState, useState } from 'react';
import Form from 'next/form';
import { Copy, Download, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { copyMatriksAction, deleteMatriksAction, importMatriksSheet, saveMatriks } from '@/app/(crm)/matriks/actions';
import { DIVISI, Divisi, divisiLabel, MatriksRecord } from '@/lib/matriksForm';
import type { FormState } from '@/lib/userForm';
import { FormMessage, SubmitButton } from './AuthForms';
import { Modal } from './Modal';

const text = (s: string) => s || <span className="muted-small">-</span>;

/** Halaman CRUD matriks KPI: tab per divisi, tabel poin matriks, salin dari bulan lalu, impor dari sheet. */
export function MatriksManager({ month, records }: { month: string; records: MatriksRecord[] }) {
  const [divisi, setDivisi] = useState<Divisi>('CSCRM');
  const [editor, setEditor] = useState<{ record: MatriksRecord | null; key: number } | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [flash, setFlash] = useState('');
  const [copyState, copyAction] = useActionState(copyMatriksAction, undefined);

  const shown = records.filter((r) => r.divisi === divisi);
  const filled = shown.filter((r) => r.result).length;

  const openEditor = (record: MatriksRecord | null) => {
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
          <div className="promo-toolbar-actions">
            <button type="button" className="btn-ghost" onClick={() => setImportOpen(true)}>
              <Upload size={15} /> Impor
            </button>
            <a className="btn-ghost" href={`/api/export/matriks?bulan=${month}`} title="Export matriks bulan ini">
              <Download size={15} /> Export
            </a>
            <button type="button" className="btn-primary-gradient" onClick={() => openEditor(null)}>
              <Plus size={15} /> Tambah Matriks
            </button>
          </div>
        </div>

        {DIVISI.length > 1 && (
          <div className="tabs matriks-tabs" role="tablist">
            {DIVISI.map((d) => {
            const count = records.filter((r) => r.divisi === d.code).length;
            return (
              <button
                key={d.code}
                type="button"
                role="tab"
                aria-selected={divisi === d.code}
                className={`btn-ghost${divisi === d.code ? ' active' : ''}`}
                onClick={() => {
                  setDivisi(d.code);
                  setFlash('');
                }}
              >
                {d.label}
                {count > 0 && <span className="muted-small"> ({count})</span>}
              </button>
            );
            })}
          </div>
        )}

        {flash && (
          <div className="promo-flash">
            <div className="form-msg ok" role="status">
              {flash}
            </div>
          </div>
        )}

        <div className="table-toolbar">
          <span>
            <strong>Matriks {divisiLabel(divisi)}</strong> · {shown.length} poin, {filled} sudah ada result
          </span>
        </div>
        {shown.length === 0 ? (
          <div className="matriks-empty">
            <p>Belum ada matriks {divisiLabel(divisi)} untuk bulan ini.</p>
            <form action={copyAction}>
              <input type="hidden" name="bulan" value={month} />
              <input type="hidden" name="divisi" value={divisi} />
              <SubmitButton pending="Menyalin...">
                <Copy size={15} /> Salin matriks bulan lalu
              </SubmitButton>
            </form>
            <FormMessage state={copyState} />
            <p className="muted-small">Poin matriks & norm disalin; Result, Argument, dan Koreksi dikosongkan untuk diisi bulan ini.</p>
          </div>
        ) : (
          <div className="table-wrapper">
            <table className="data-table compact promo-table">
              <thead>
                <tr>
                  <th className="num">No</th>
                  <th>Matriks</th>
                  <th>Norm</th>
                  <th>Result</th>
                  <th>Argument</th>
                  <th>Koreksi</th>
                  <th className="num">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id}>
                    <td className="num">{r.urutan}</td>
                    <td className="respon-text strong">{r.matriks}</td>
                    <td className="respon-text">{text(r.norm)}</td>
                    <td className="respon-text">{r.result ? <strong>{r.result}</strong> : <span className="pill tone-warning">Belum diisi</span>}</td>
                    <td className="respon-text">{text(r.argument)}</td>
                    <td className="respon-text">{text(r.koreksi)}</td>
                    <td>
                      <div className="row-actions">
                        <button type="button" className="icon-link" onClick={() => openEditor(r)} title="Edit" aria-label={`Edit matriks ${r.matriks}`}>
                          <Pencil size={15} />
                        </button>
                        <form
                          action={deleteMatriksAction}
                          onSubmit={(e) => {
                            if (!confirm(`Hapus matriks "${r.matriks}"?`)) e.preventDefault();
                          }}
                        >
                          <input type="hidden" name="id" value={r.id} />
                          <button type="submit" className="icon-link danger" title="Hapus" aria-label={`Hapus matriks ${r.matriks}`}>
                            <Trash2 size={15} />
                          </button>
                        </form>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Modal open={!!editor} onClose={() => setEditor(null)} title={editor?.record ? 'Edit Matriks' : 'Tambah Matriks'}>
        {editor && (
          <MatriksForm
            key={editor.key}
            record={editor.record}
            month={month}
            divisi={divisi}
            onCancel={() => setEditor(null)}
            onSaved={(msg) => {
              setEditor(null);
              setFlash(msg);
            }}
          />
        )}
      </Modal>
      <Modal open={importOpen} onClose={() => setImportOpen(false)} title="Impor dari Google Sheet">
        {importOpen && <ImportMatriksForm month={month} divisi={divisi} />}
      </Modal>
    </>
  );
}

function MatriksForm({
  record,
  month,
  divisi,
  onCancel,
  onSaved,
}: {
  record: MatriksRecord | null;
  month: string;
  divisi: Divisi;
  onCancel: () => void;
  onSaved: (msg: string) => void;
}) {
  const [state, action] = useActionState(async (prev: FormState, fd: FormData) => {
    const result = await saveMatriks(prev, fd);
    if (result?.ok) onSaved(result.ok);
    return result;
  }, undefined);

  return (
    <form action={action} className="auth-form">
      {record && <input type="hidden" name="id" value={record.id} />}
      <input type="hidden" name="bulan" value={record?.bulan ?? month} />
      <div className="form-row">
        {DIVISI.length > 1 ? (
          <label className="field">
            <span>Divisi</span>
            <select className="dropdown-select" name="divisi" defaultValue={record?.divisi ?? divisi}>
              {DIVISI.map((d) => (
                <option key={d.code} value={d.code}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <input type="hidden" name="divisi" value={record?.divisi ?? divisi} />
        )}
        <label className="field">
          <span>No urut (kosong = paling bawah)</span>
          <input className="input-text num" type="number" name="urutan" min={1} max={999} defaultValue={record?.urutan ?? ''} />
        </label>
      </div>
      <label className="field">
        <span>Matriks (poin penilaian)</span>
        <input className="input-text" name="matriks" maxLength={300} defaultValue={record?.matriks ?? ''} placeholder="mis. First Response Time CRM" required />
      </label>
      <div className="form-row">
        <label className="field">
          <span>Norm (target)</span>
          <input className="input-text" name="norm" maxLength={200} defaultValue={record?.norm ?? ''} placeholder="mis. 30 menit / 45% / 3,7" />
        </label>
        <label className="field">
          <span>Result (hasil)</span>
          <input className="input-text" name="result" maxLength={200} defaultValue={record?.result ?? ''} placeholder="mis. 60 menit" />
        </label>
      </div>
      <label className="field">
        <span>Argument (penjelasan hasil)</span>
        <textarea className="input-text" name="argument" rows={3} maxLength={1000} defaultValue={record?.argument ?? ''} />
      </label>
      <label className="field">
        <span>Koreksi (saran perbaikan)</span>
        <textarea className="input-text" name="koreksi" rows={3} maxLength={1000} defaultValue={record?.koreksi ?? ''} />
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

function ImportMatriksForm({ month, divisi }: { month: string; divisi: Divisi }) {
  const [state, action] = useActionState(importMatriksSheet, undefined);
  return (
    <form action={action} className="auth-form" key={state?.ok}>
      <div className="form-row">
        <label className="field">
          <span>Bulan</span>
          <input className="input-text" type="month" name="bulan" defaultValue={month} required />
        </label>
        {DIVISI.length > 1 ? (
          <label className="field">
            <span>Divisi</span>
            <select className="dropdown-select" name="divisi" defaultValue={divisi}>
              {DIVISI.map((d) => (
                <option key={d.code} value={d.code}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <input type="hidden" name="divisi" value={divisi} />
        )}
      </div>
      <label className="field">
        <span>File dari HC (.xlsx / .csv)</span>
        <input className="input-text" type="file" name="file" accept=".xlsx,.csv,text/csv" />
      </label>
      <p className="muted-small">
        File spreadsheet yang diisi HC: download dari Google Sheet sebagai .xlsx, lalu upload. Kolom dikenali dari judulnya (MATRIKS / KPI, NORM /
        TARGET, RESULT / REALISASI, ARGUMENT, KOREKSI). Bila ada sheet bernama sama dengan divisi, sheet itu yang dipakai.
      </p>
      <details className="paste-alt">
        <summary>atau tempel dari Google Sheet</summary>
        <label className="field">
          <span>Tempel data (kolom NO sampai KOREKSI)</span>
          <textarea className="input-text promo-import" name="data" rows={6} placeholder={'1\tFirst Response Time CRM\t30 menit\t60 menit\t...\t...'} />
        </label>
      </details>
      <p className="muted-small">Matriks divisi itu di bulan itu akan diganti hasil impor.</p>
      <FormMessage state={state} />
      <SubmitButton pending="Mengimpor...">Impor</SubmitButton>
    </form>
  );
}
