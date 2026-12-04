'use client';

import { Fragment, useActionState, useState } from 'react';
import Form from 'next/form';
import { ArrowDown, ArrowUp, CheckSquare, Download, Pencil, Plus, Search, Square, Trash2 } from 'lucide-react';
import { deleteResponAction, saveRespon, toggleDitagihAction } from '@/app/(crm)/respon/actions';
import {
  AKSI_SUGGESTIONS,
  CHAT_CATEGORIES,
  ChatCategory,
  RESPON_PRODUCTS,
  responProductLabel,
  ResponProduct,
  ResponRecord,
  ResponTotals,
  sumRespon,
} from '@/lib/responForm';
import type { FormState } from '@/lib/userForm';
import { formatDate, formatNumber } from '@/utils/formatters';
import { FormMessage, SubmitButton } from './AuthForms';
import { Modal } from './Modal';

const CATEGORY_TONE: Record<ChatCategory, string> = { 'First Contact': 'info', Discussion: 'warning', Negotiation: 'success' };
const cell = (n: number) => (n ? formatNumber(n) : <span className="muted-small">-</span>);

function TotalCells({ t }: { t: ResponTotals }) {
  return (
    <>
      <td className="num strong">{cell(t.respon)}</td>
      {CHAT_CATEGORIES.map((k) => (
        <td key={k} className="num">
          {cell(t.perKategori[k])}
        </td>
      ))}
      <td className="num">{cell(t.ditagih)}</td>
      <td className="num">{cell(t.adaHasil)}</td>
    </>
  );
}

type Filter<T extends string> = 'all' | T;
type TagihFilter = 'all' | 'belum' | 'sudah';

/** Halaman CRUD monitoring respon: rekap per CS, tabel per respon customer, dan popup tambah/edit. */
export function ResponManager({
  month,
  records,
  suggestions,
  defaultTanggal,
  canSetAksi,
}: {
  month: string;
  records: ResponRecord[];
  suggestions: { cs: string[]; aksi: string[] };
  defaultTanggal: string;
  canSetAksi: boolean; // rekomendasi aksi hanya diisi koor / SPV (admin)
}) {
  const [cs, setCs] = useState('all');
  const [produk, setProduk] = useState<Filter<ResponProduct>>('all');
  const [kategori, setKategori] = useState<Filter<ChatCategory>>('all');
  const [tagih, setTagih] = useState<TagihFilter>('all');
  const [query, setQuery] = useState('');
  const [newestFirst, setNewestFirst] = useState(true);
  const [editor, setEditor] = useState<{ record: ResponRecord | null; key: number } | null>(null);
  const [flash, setFlash] = useState('');

  // Rekap mengikuti semua filter kecuali CS; tabel juga mengikuti filter CS.
  const q = query.trim().toLowerCase();
  const scoped = records.filter(
    (r) =>
      (produk === 'all' || r.produk === produk) &&
      (kategori === 'all' || r.kategori === kategori) &&
      (tagih === 'all' || r.ditagih === (tagih === 'sudah')) &&
      (!q || `${r.nama} ${r.nomor} ${r.kendala} ${r.aksi} ${r.autotext} ${r.hasil}`.toLowerCase().includes(q)),
  );
  const shown = scoped.filter((r) => cs === 'all' || r.cs === cs);
  const sorted = newestFirst ? [...shown].sort((a, b) => (a.tanggal === b.tanggal ? 0 : a.tanggal < b.tanggal ? 1 : -1)) : shown;

  const byCs = new Map<string, ResponRecord[]>();
  for (const r of scoped) byCs.set(r.cs, [...(byCs.get(r.cs) ?? []), r]);
  const rekapRows = [...byCs.entries()].map(([name, list]) => ({ name, totals: sumRespon(list) })).sort((a, b) => a.name.localeCompare(b.name));
  const csOptions = [...new Set(records.map((r) => r.cs))].sort();

  const openEditor = (record: ResponRecord | null) => {
    setFlash('');
    setEditor({ record, key: Date.now() });
  };
  const cols = 10;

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
            <span>Produk</span>
            <select className="dropdown-select" value={produk} onChange={(e) => setProduk(e.currentTarget.value as Filter<ResponProduct>)}>
              <option value="all">Semua produk</option>
              {RESPON_PRODUCTS.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Kategori Chat</span>
            <select className="dropdown-select" value={kategori} onChange={(e) => setKategori(e.currentTarget.value as Filter<ChatCategory>)}>
              <option value="all">Semua kategori</option>
              {CHAT_CATEGORIES.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Tagih Hasil</span>
            <select className="dropdown-select" value={tagih} onChange={(e) => setTagih(e.currentTarget.value as TagihFilter)}>
              <option value="all">Semua</option>
              <option value="belum">Belum ditagih</option>
              <option value="sudah">Sudah ditagih</option>
            </select>
          </label>
          <label className="field">
            <span>Cari</span>
            <div className="input-icon">
              <Search size={15} />
              <input className="input-text" value={query} onChange={(e) => setQuery(e.currentTarget.value)} placeholder="Nama, nomor, kendala, hasil..." />
            </div>
          </label>
          <div className="promo-toolbar-actions">
            <a className="btn-ghost" href={`/api/export/respon?bulan=${month}`}>
              <Download size={15} /> Export
            </a>
            <button type="button" className="btn-primary-gradient" onClick={() => openEditor(null)}>
              <Plus size={15} /> Tambah Respon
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
            {produk !== 'all' && ` · ${responProductLabel(produk)}`}
            {kategori !== 'all' && ` · ${kategori}`} · klik nama untuk melihat rinciannya
          </span>
        </div>
        <div className="table-wrapper">
          <table className="data-table compact promo-table">
            <thead>
              <tr>
                <th>Nama CS</th>
                <th className="num">Respon</th>
                {CHAT_CATEGORIES.map((k) => (
                  <th key={k} className="num">
                    {k}
                  </th>
                ))}
                <th className="num">Sudah Ditagih</th>
                <th className="num">Ada Hasil</th>
              </tr>
            </thead>
            <tbody>
              {rekapRows.length === 0 && (
                <tr>
                  <td colSpan={CHAT_CATEGORIES.length + 4} className="empty">
                    Belum ada respon bulan ini.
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
                  <TotalCells t={r.totals} />
                </tr>
              ))}
            </tbody>
            {rekapRows.length > 0 && (
              <tfoot>
                <tr>
                  <th>Total</th>
                  <TotalCells t={sumRespon(scoped)} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

      <section className="table-card">
        <div className="table-toolbar">
          <span>
            <strong>Respon customer</strong>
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
                <th>Customer</th>
                <th>Produk</th>
                <th>Kategori</th>
                <th>Kendala</th>
                <th>Rekomendasi Aksi</th>
                <th>Tagih</th>
                <th>Hasil</th>
                <th className="num">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {sorted.length === 0 && (
                <tr>
                  <td colSpan={cols} className="empty">
                    Belum ada data yang cocok. Klik <strong>Tambah Respon</strong> untuk mengisi.
                  </td>
                </tr>
              )}
              {sorted.map((r) => {
                const label = `${r.nama} (${r.cs}, ${formatDate(r.tanggal)})`;
                return (
                  <tr key={r.id}>
                    <td className="nowrap strong">{formatDate(r.tanggal)}</td>
                    <td className="nowrap">{r.cs}</td>
                    <td className="nowrap">
                      {r.nama}
                      {r.nomor && (
                        <div className="muted-small">
                          <a className="link" href={`https://wa.me/${r.nomor}`} target="_blank" rel="noreferrer">
                            {r.nomor}
                          </a>
                        </div>
                      )}
                    </td>
                    <td className="nowrap">{responProductLabel(r.produk)}</td>
                    <td>
                      <span className={`pill tone-${CATEGORY_TONE[r.kategori]}`}>{r.kategori}</span>
                    </td>
                    <td className="respon-text">{r.kendala}</td>
                    <td className="respon-text">
                      {r.aksi || <span className="muted-small">-</span>}
                      {r.autotext && <div className="muted-small">Autotext: {r.autotext}</div>}
                    </td>
                    <td>
                      <form action={toggleDitagihAction}>
                        <input type="hidden" name="id" value={r.id} />
                        <input type="hidden" name="ditagih" value={r.ditagih ? '0' : '1'} />
                        <button
                          type="submit"
                          className={`icon-link${r.ditagih ? ' checked' : ''}`}
                          title={r.ditagih ? 'Sudah ditagih (klik untuk batal)' : 'Tandai sudah ditagih'}
                          aria-label={r.ditagih ? `Batalkan tagih hasil ${label}` : `Tandai sudah tagih hasil ${label}`}
                        >
                          {r.ditagih ? <CheckSquare size={16} /> : <Square size={16} />}
                        </button>
                      </form>
                    </td>
                    <td className="respon-text">{r.hasil || <span className="muted-small">-</span>}</td>
                    <td>
                      <div className="row-actions">
                        <button type="button" className="icon-link" onClick={() => openEditor(r)} title="Edit" aria-label={`Edit respon ${label}`}>
                          <Pencil size={15} />
                        </button>
                        <form
                          action={deleteResponAction}
                          onSubmit={(e) => {
                            if (!confirm(`Hapus respon ${label}?`)) e.preventDefault();
                          }}
                        >
                          <input type="hidden" name="id" value={r.id} />
                          <button type="submit" className="icon-link danger" title="Hapus" aria-label={`Hapus respon ${label}`}>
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

      <Modal open={!!editor} onClose={() => setEditor(null)} title={editor?.record ? 'Edit Respon Customer' : 'Tambah Respon Customer'}>
        {editor && (
          <ResponForm
            key={editor.key}
            record={editor.record}
            suggestions={suggestions}
            canSetAksi={canSetAksi}
            defaults={{
              tanggal: defaultTanggal,
              cs: cs === 'all' ? '' : cs,
              produk: produk === 'all' ? 'GM' : produk,
              kategori: kategori === 'all' ? 'First Contact' : kategori,
            }}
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
  produk: ResponProduct;
  kategori: ChatCategory;
}

/** Isian satu respon customer. "Simpan & tambah lagi" mengosongkan data customer tapi tetap memakai tanggal, CS, produk & kategori. */
function ResponForm({
  record,
  suggestions,
  defaults,
  onCancel,
  onSaved,
  canSetAksi,
}: {
  record: ResponRecord | null;
  canSetAksi: boolean;
  suggestions: { cs: string[]; aksi: string[] };
  defaults: Sticky;
  onCancel: () => void;
  onSaved: (msg: string) => void;
}) {
  const [sticky, setSticky] = useState<Sticky>(() =>
    record ? { tanggal: record.tanggal, cs: record.cs, produk: record.produk, kategori: record.kategori } : defaults,
  );
  const [round, setRound] = useState(0); // naik setiap "tambah lagi" supaya isian lain kosong kembali
  const [state, action] = useActionState(async (prev: FormState, fd: FormData) => {
    const result = await saveRespon(prev, fd);
    if (!result?.ok) return result;
    if (fd.get('lanjut') !== '1') {
      onSaved(result.ok);
      return result;
    }
    const text = (name: string) => String(fd.get(name) ?? '');
    setSticky({ tanggal: text('tanggal'), cs: text('cs'), produk: text('produk') as ResponProduct, kategori: text('kategori') as ChatCategory });
    setRound((r) => r + 1);
    return { ok: `${result.ok} Silakan isi respon berikutnya.` };
  }, undefined);

  const aksiOptions = [...new Set([...AKSI_SUGGESTIONS, ...suggestions.aksi])];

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
            <input className="input-text" name="cs" list="respon-cs" defaultValue={sticky.cs} placeholder="mis. INDRI" autoComplete="off" required />
            <datalist id="respon-cs">
              {suggestions.cs.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
          </label>
        </div>
        <div className="form-row">
          <label className="field">
            <span>Nama Customer</span>
            <input className="input-text" name="nama" defaultValue={record?.nama ?? ''} maxLength={150} autoComplete="off" required />
          </label>
          <label className="field">
            <span>Nomor Customer</span>
            <input className="input-text" name="nomor" inputMode="tel" defaultValue={record?.nomor ?? ''} placeholder="628..." maxLength={20} autoComplete="off" />
          </label>
        </div>
        <div className="form-row">
          <label className="field">
            <span>Produk</span>
            <select className="dropdown-select" name="produk" defaultValue={sticky.produk}>
              {RESPON_PRODUCTS.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Kategori Chat</span>
            <select className="dropdown-select" name="kategori" defaultValue={sticky.kategori}>
              {CHAT_CATEGORIES.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="field">
          <span>Kendala / Respon Customer</span>
          <textarea
            className="input-text"
            name="kendala"
            rows={3}
            maxLength={1000}
            defaultValue={record?.kendala ?? ''}
            placeholder="mis. stok masih ada, belum ada dana, tanya produk GM Plus..."
            required
          />
        </label>
        <div className="form-row">
          {canSetAksi ? (
            <label className="field">
              <span>Rekomendasi Aksi (koor / SPV)</span>
              <input className="input-text" name="aksi" list="respon-aksi" defaultValue={record?.aksi ?? ''} maxLength={200} placeholder="mis. REFERRAL" autoComplete="off" />
              <datalist id="respon-aksi">
                {aksiOptions.map((a) => (
                  <option key={a} value={a} />
                ))}
              </datalist>
            </label>
          ) : (
            <div className="field">
              <span>Rekomendasi Aksi</span>
              <p className="muted-small readonly-field">{record?.aksi || 'Diisi oleh koor / SPV setelah respon dicatat.'}</p>
            </div>
          )}
          <label className="field">
            <span>Autotext</span>
            <input className="input-text" name="autotext" defaultValue={record?.autotext ?? ''} maxLength={500} placeholder="mis. proses konsultasi" autoComplete="off" />
          </label>
        </div>
        <label className="field">
          <span>Hasil</span>
          <textarea className="input-text" name="hasil" rows={2} maxLength={500} defaultValue={record?.hasil ?? ''} placeholder="mis. closing 3 box Gamamilk Plus" />
        </label>
        <label className="check-field">
          <input type="checkbox" name="ditagih" value="1" defaultChecked={record?.ditagih ?? false} />
          <span>Sudah tagih hasil</span>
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
