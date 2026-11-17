'use client';

import { Fragment, useActionState, useState } from 'react';
import Form from 'next/form';
import { ArrowDown, ArrowUp, Download, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { deleteBlastAction, saveBlast } from '@/app/(crm)/blasting/actions';
import {
  BLAST_PRODUCTS,
  BLAST_RITME,
  BLAST_TYPES,
  blastProductLabel,
  BlastProduct,
  BlastRecord,
  BlastTotals,
  BlastType,
  deliveryRate,
  sumBlast,
  timeRange,
} from '@/lib/blastingForm';
import { parseMoney } from '@/lib/promoForm';
import type { FormState } from '@/lib/userForm';
import { formatDate, formatNumber, formatPercent } from '@/utils/formatters';
import { FormMessage, SubmitButton } from './AuthForms';
import { Modal } from './Modal';

const num = (n: number) => (n ? formatNumber(n) : '');
const cell = (n: number) => (n ? formatNumber(n) : <span className="muted-small">-</span>);
const rateText = (v: { jumlah: number; terblast: number }) => {
  const rate = deliveryRate(v);
  return rate === null ? '' : formatPercent(rate, 1);
};

function TotalCells({ t }: { t: BlastTotals }) {
  return (
    <>
      <td className="num">{cell(t.jumlah)}</td>
      <td className="num">{cell(t.terblast)}</td>
      <td className="num">{rateText(t)}</td>
    </>
  );
}

type Filter<T extends string> = 'all' | T;

/** Halaman CRUD jadwal blasting: rekap per CS, tabel per kegiatan blast, dan popup tambah/edit. */
export function BlastingManager({
  month,
  records,
  suggestions,
  defaultTanggal,
}: {
  month: string;
  records: BlastRecord[];
  suggestions: { cs: string[]; nomorWa: string[] };
  defaultTanggal: string;
}) {
  const [cs, setCs] = useState('all');
  const [tipe, setTipe] = useState<Filter<BlastType>>('all');
  const [produk, setProduk] = useState<Filter<BlastProduct>>('all');
  const [query, setQuery] = useState('');
  const [newestFirst, setNewestFirst] = useState(true);
  const [editor, setEditor] = useState<{ record: BlastRecord | null; key: number } | null>(null);
  const [flash, setFlash] = useState('');

  // Rekap mengikuti filter tipe, produk & pencarian; tabel juga mengikuti filter CS.
  const q = query.trim().toLowerCase();
  const scoped = records.filter(
    (r) =>
      (tipe === 'all' || r.tipe === tipe) &&
      (produk === 'all' || r.produk === produk) &&
      (!q || `${r.data} ${r.ritme} ${r.nomorWa} ${r.feedback}`.toLowerCase().includes(q)),
  );
  const shown = scoped.filter((r) => cs === 'all' || r.cs === cs);
  const sorted = newestFirst ? [...shown].sort((a, b) => (a.tanggal === b.tanggal ? 0 : a.tanggal < b.tanggal ? 1 : -1)) : shown;

  const byCs = new Map<string, BlastRecord[]>();
  for (const r of scoped) byCs.set(r.cs, [...(byCs.get(r.cs) ?? []), r]);
  const rekapRows = [...byCs.entries()].map(([name, list]) => ({ name, totals: sumBlast(list) })).sort((a, b) => a.name.localeCompare(b.name));
  const csOptions = [...new Set(records.map((r) => r.cs))].sort();

  const openEditor = (record: BlastRecord | null) => {
    setFlash('');
    setEditor({ record, key: Date.now() });
  };
  const cols = 12;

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
            <span>Nama CS</span>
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
            <span>Tipe</span>
            <select className="dropdown-select" value={tipe} onChange={(e) => setTipe(e.currentTarget.value as Filter<BlastType>)}>
              <option value="all">Semua tipe</option>
              {BLAST_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Produk</span>
            <select className="dropdown-select" value={produk} onChange={(e) => setProduk(e.currentTarget.value as Filter<BlastProduct>)}>
              <option value="all">Semua produk</option>
              {BLAST_PRODUCTS.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Cari</span>
            <div className="input-icon">
              <Search size={15} />
              <input className="input-text" value={query} onChange={(e) => setQuery(e.currentTarget.value)} placeholder="Data, nomor WA, feedback..." />
            </div>
          </label>
          <div className="promo-toolbar-actions">
            <a className="btn-ghost" href={`/api/export/blasting?bulan=${month}`}>
              <Download size={15} /> Export
            </a>
            <button type="button" className="btn-primary-gradient" onClick={() => openEditor(null)}>
              <Plus size={15} /> Tambah Blast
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
            {produk !== 'all' && ` · ${blastProductLabel(produk)}`}
            {tipe !== 'all' && ` · ${tipe}`} · klik nama untuk melihat rinciannya
          </span>
        </div>
        <div className="table-wrapper">
          <table className="data-table compact promo-table">
            <thead>
              <tr>
                <th>Nama CS</th>
                <th className="num">Blast</th>
                <th className="num">Jumlah Data</th>
                <th className="num">Ter-Blast</th>
                <th className="num">% Terkirim</th>
              </tr>
            </thead>
            <tbody>
              {rekapRows.length === 0 && (
                <tr>
                  <td colSpan={5} className="empty">
                    Belum ada blasting bulan ini.
                  </td>
                </tr>
              )}
              {rekapRows.map((r) => (
                <tr key={r.name} className={cs === r.name ? 'row-highlight' : undefined}>
                  <td>
                    <button type="button" className="link strong" onClick={() => setCs(cs === r.name ? 'all' : r.name)}>
                      {r.name}
                    </button>
                  </td>
                  <td className="num">{formatNumber(r.totals.blast)}x</td>
                  <TotalCells t={r.totals} />
                </tr>
              ))}
            </tbody>
            {rekapRows.length > 0 && (
              <tfoot>
                <tr>
                  <th>Total</th>
                  <td className="num">{formatNumber(scoped.length)}x</td>
                  <TotalCells t={sumBlast(scoped)} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

      <section className="table-card">
        <div className="table-toolbar">
          <span>
            <strong>Jadwal blasting</strong>
            {cs !== 'all' && ` · ${cs}`} · {sorted.length} data
          </span>
          {cs !== 'all' && (
            <button type="button" className="link" onClick={() => setCs('all')}>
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
                <th>Nama CS</th>
                <th>Tipe</th>
                <th>Produk</th>
                <th>Data</th>
                <th>Jam</th>
                <th className="num">Jumlah</th>
                <th className="num">Ter-Blast</th>
                <th className="num">%</th>
                <th>Nomor WA</th>
                <th>Diubah</th>
                <th className="num">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {sorted.length === 0 && (
                <tr>
                  <td colSpan={cols} className="empty">
                    Belum ada data yang cocok. Klik <strong>Tambah Blast</strong> untuk mengisi.
                  </td>
                </tr>
              )}
              {sorted.map((r) => {
                const label = `${r.cs} - ${blastProductLabel(r.produk)} ${formatDate(r.tanggal)}`;
                return (
                  <tr key={r.id}>
                    <td className="nowrap strong">{formatDate(r.tanggal)}</td>
                    <td className="nowrap">{r.cs}</td>
                    <td className="nowrap">
                      {r.tipe}
                      {r.ritme && <div className="muted-small">{r.ritme}</div>}
                    </td>
                    <td className="nowrap">{blastProductLabel(r.produk)}</td>
                    <td>
                      {r.data}
                      {r.feedback && <div className="muted-small">Feedback: {r.feedback}</div>}
                    </td>
                    <td className="nowrap">{timeRange(r.mulai, r.selesai) || <span className="muted-small">-</span>}</td>
                    <TotalCells t={{ blast: 1, jumlah: r.jumlah, terblast: r.terblast }} />
                    <td className="nowrap">{r.nomorWa || <span className="muted-small">-</span>}</td>
                    <td className="nowrap muted-small">
                      {r.by || '-'}
                      <div>
                        {formatDate(r.at.slice(0, 10))} {r.at.slice(11, 16)}
                      </div>
                    </td>
                    <td>
                      <div className="row-actions">
                        <button type="button" className="icon-link" onClick={() => openEditor(r)} title="Edit" aria-label={`Edit blast ${label}`}>
                          <Pencil size={15} />
                        </button>
                        <form
                          action={deleteBlastAction}
                          onSubmit={(e) => {
                            if (!confirm(`Hapus blast ${label}?`)) e.preventDefault();
                          }}
                        >
                          <input type="hidden" name="id" value={r.id} />
                          <button type="submit" className="icon-link danger" title="Hapus" aria-label={`Hapus blast ${label}`}>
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
                  <th colSpan={6}>Total ({sorted.length} blast)</th>
                  <TotalCells t={sumBlast(sorted)} />
                  <td colSpan={3} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

      <Modal open={!!editor} onClose={() => setEditor(null)} title={editor?.record ? 'Edit Jadwal Blasting' : 'Tambah Jadwal Blasting'}>
        {editor && (
          <BlastForm
            key={editor.key}
            record={editor.record}
            suggestions={suggestions}
            defaults={{ tanggal: defaultTanggal, cs: cs === 'all' ? '' : cs, tipe: tipe === 'all' ? 'Promo' : tipe, produk: produk === 'all' ? 'GM' : produk }}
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

interface Sticky {
  tanggal: string;
  cs: string;
  produk: BlastProduct;
  ritme: string;
  nomorWa: string;
}

/** Isian satu kegiatan blast. "Simpan & tambah lagi" mengosongkan isian blast tapi tetap memakai tanggal, CS, tipe, produk & nomor WA. */
function BlastForm({
  record,
  suggestions,
  defaults,
  onCancel,
  onSaved,
}: {
  record: BlastRecord | null;
  suggestions: { cs: string[]; nomorWa: string[] };
  defaults: { tanggal: string; cs: string; tipe: BlastType; produk: BlastProduct };
  onCancel: () => void;
  onSaved: (msg: string) => void;
}) {
  const [tipe, setTipe] = useState<BlastType>(record?.tipe ?? defaults.tipe);
  const [sticky, setSticky] = useState<Sticky>(() => ({
    tanggal: record?.tanggal ?? defaults.tanggal,
    cs: record?.cs ?? defaults.cs,
    produk: record?.produk ?? defaults.produk,
    ritme: record?.ritme ?? '',
    nomorWa: record?.nomorWa ?? '',
  }));
  const [round, setRound] = useState(0); // naik setiap "tambah lagi" supaya isian lain kosong kembali
  const [jumlah, setJumlah] = useState(num(record?.jumlah ?? 0));
  const [terblast, setTerblast] = useState(num(record?.terblast ?? 0));
  const [state, action] = useActionState(async (prev: FormState, fd: FormData) => {
    const result = await saveBlast(prev, fd);
    if (!result?.ok) return result;
    if (fd.get('lanjut') !== '1') {
      onSaved(result.ok);
      return result;
    }
    const text = (name: string) => String(fd.get(name) ?? '');
    setSticky({ tanggal: text('tanggal'), cs: text('cs'), produk: text('produk') as BlastProduct, ritme: text('ritme'), nomorWa: text('nomor_wa') });
    setJumlah('');
    setTerblast('');
    setRound((r) => r + 1);
    return { ok: `${result.ok} Silakan isi blast berikutnya.` };
  }, undefined);

  const rate = rateText({ jumlah: parseMoney(jumlah), terblast: parseMoney(terblast) });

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
            <span>Nama CS</span>
            <input className="input-text" name="cs" list="blast-cs" defaultValue={sticky.cs} placeholder="mis. SHERLY" autoComplete="off" required />
            <datalist id="blast-cs">
              {suggestions.cs.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
          </label>
        </div>
        <div className="form-row">
          <label className="field">
            <span>Tipe Blasting</span>
            <select className="dropdown-select" name="tipe" value={tipe} onChange={(e) => setTipe(e.currentTarget.value as BlastType)}>
              {BLAST_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Ritme{tipe === 'Ritme' ? '' : ' (khusus tipe Ritme)'}</span>
            <input
              className="input-text"
              name="ritme"
              list="blast-ritme"
              defaultValue={sticky.ritme}
              disabled={tipe !== 'Ritme'}
              placeholder={tipe === 'Ritme' ? 'mis. Tanya Kabar' : '-'}
              maxLength={50}
              autoComplete="off"
            />
            <datalist id="blast-ritme">
              {BLAST_RITME.map((r) => (
                <option key={r} value={r} />
              ))}
            </datalist>
          </label>
        </div>
        <div className="form-row">
          <label className="field">
            <span>Produk</span>
            <select className="dropdown-select" name="produk" defaultValue={sticky.produk}>
              {BLAST_PRODUCTS.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Data</span>
            <input className="input-text" name="data" defaultValue={record?.data ?? ''} placeholder="mis. RO 1 UP SEPT" maxLength={200} autoComplete="off" required />
          </label>
        </div>
        <div className="form-row">
          <label className="field">
            <span>Mulai Blast</span>
            <input className="input-text" type="time" name="mulai" defaultValue={record?.mulai ?? ''} />
          </label>
          <label className="field">
            <span>Selesai Blast</span>
            <input className="input-text" type="time" name="selesai" defaultValue={record?.selesai ?? ''} />
          </label>
        </div>
        <div className="promo-fields">
          <label className="field">
            <span>Jumlah Data</span>
            <input
              className="input-text num"
              name="jumlah"
              inputMode="numeric"
              autoComplete="off"
              placeholder="0"
              value={jumlah}
              onChange={(e) => setJumlah(num(parseMoney(e.currentTarget.value)))}
            />
          </label>
          <label className="field">
            <span>Data Ter-Blast</span>
            <input
              className="input-text num"
              name="terblast"
              inputMode="numeric"
              autoComplete="off"
              placeholder="0"
              value={terblast}
              onChange={(e) => setTerblast(num(parseMoney(e.currentTarget.value)))}
            />
          </label>
          <label className="field">
            <span>Nomor WA</span>
            <input className="input-text" name="nomor_wa" list="blast-wa" defaultValue={sticky.nomorWa} placeholder="MEKARI / 628..." maxLength={50} autoComplete="off" />
            <datalist id="blast-wa">
              {['MEKARI', ...suggestions.nomorWa.filter((w) => w !== 'MEKARI')].map((w) => (
                <option key={w} value={w} />
              ))}
            </datalist>
          </label>
        </div>
        <label className="field">
          <span>Feedback (opsional)</span>
          <textarea className="input-text" name="feedback" rows={2} maxLength={500} defaultValue={record?.feedback ?? ''} placeholder="mis. tidak ada respon" />
        </label>
      </Fragment>
      <div className="note">
        <span>
          Terkirim: <strong>{rate || '-'}</strong> dari jumlah data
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
