'use client';

import { useActionState, useMemo, useState } from 'react';
import Form from 'next/form';
import { Copy, Download, Upload } from 'lucide-react';
import { copyMatriksAction, deleteMatriksRow, importMatriksSheet, saveMatriksRow } from '@/app/(crm)/matriks/actions';
import { DIVISI, Divisi, divisiLabel, MatriksRecord } from '@/lib/matriksForm';
import { FormMessage, SubmitButton } from './AuthForms';
import { Modal } from './Modal';
import { SheetColumn, SheetGrid, SheetSaveResult, SheetValues } from './SheetGrid';

/** Halaman matriks KPI: tabel poin matriks yang langsung diisi seperti spreadsheet, salin dari bulan lalu, impor dari sheet. */
export function MatriksManager({ month, records }: { month: string; records: MatriksRecord[] }) {
  const [divisi, setDivisi] = useState<Divisi>('CSCRM');
  const [importOpen, setImportOpen] = useState(false);
  const [copyState, copyAction] = useActionState(copyMatriksAction, undefined);

  const shown = useMemo(() => records.filter((r) => r.divisi === divisi), [records, divisi]);
  const filled = shown.filter((r) => r.result).length;

  const sheetRecords = useMemo(
    () =>
      [...shown]
        .sort((a, b) => a.urutan - b.urutan || a.id - b.id)
        .map((r) => ({
          id: r.id,
          values: { urutan: String(r.urutan), matriks: r.matriks, norm: r.norm, result: r.result, argument: r.argument, koreksi: r.koreksi },
          note: r.by ? `Diubah ${r.by} ${r.at.slice(0, 16)}` : undefined,
        })),
    [shown],
  );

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
                onClick={() => setDivisi(d.code)}
              >
                {d.label}
                {count > 0 && <span className="muted-small"> ({count})</span>}
              </button>
            );
            })}
          </div>
        )}

        {shown.length === 0 && (
          <div className="matriks-empty">
            <p>Belum ada matriks {divisiLabel(divisi)} untuk bulan ini. Ketik langsung di tabel di bawah, atau:</p>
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
        )}
      </section>

      <SheetGrid
        key={divisi}
        name="matriks"
        records={sheetRecords}
        columns={COLUMNS}
        defaults={{ urutan: '', matriks: '', norm: '', result: '', argument: '', koreksi: '' }}
        required={['matriks']}
        save={(id, v) => saveRow(id, v, month, divisi)}
        remove={deleteMatriksRow}
        deleteLabel={(v) => `matriks "${v.matriks}"`}
        title={
          <>
            <strong>Matriks {divisiLabel(divisi)}</strong> · {shown.length} poin, {filled} sudah ada result · langsung ketik di tabel
          </>
        }
        help="No urut boleh dikosongkan (otomatis paling bawah). Baris baru tersimpan begitu kolom Matriks terisi."
      />

      <Modal open={importOpen} onClose={() => setImportOpen(false)} title="Impor dari Google Sheet">
        {importOpen && <ImportMatriksForm month={month} divisi={divisi} />}
      </Modal>
    </>
  );
}

// ================= Kolom tabel isian =================

const COLUMNS: SheetColumn[] = [
  { key: 'urutan', label: 'No', width: 56, kind: 'num', sticky: true, placeholder: 'auto' },
  { key: 'matriks', label: 'Matriks', width: 260, kind: 'area', sticky: true, bold: true, placeholder: 'Ketik poin penilaian...', max: 300 },
  { key: 'norm', label: 'Norm', width: 150, kind: 'area', placeholder: 'mis. 30 menit', max: 200 },
  { key: 'result', label: 'Result', width: 150, kind: 'area', bold: true, max: 200 },
  { key: 'argument', label: 'Argument', width: 260, kind: 'area', max: 1000 },
  { key: 'koreksi', label: 'Koreksi', width: 260, kind: 'area', max: 1000 },
];

async function saveRow(id: number | null, v: SheetValues, month: string, divisi: Divisi): Promise<SheetSaveResult> {
  const result = await saveMatriksRow(id, { ...v, urutan: v.urutan.replace(/\D/g, ''), bulan: month, divisi });
  if (result.error) return result;
  return { id: result.id, values: { urutan: String(result.urutan ?? v.urutan) } };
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
