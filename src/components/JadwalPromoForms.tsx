'use client';

import { useActionState, useState } from 'react';
import Form from 'next/form';
import { Download, FileSpreadsheet, Pencil, Plus, Search, Trash2, Upload } from 'lucide-react';
import { deleteJadwalPromoAction, saveJadwalPromo, uploadJadwalPromo } from '@/app/(crm)/jadwal-promo/actions';
import { JadwalPromoRecord, JP_PRODUCTS, jpProductLabel, JpProduct, promoUpsell, sumCapaian, VALUE_CREATION } from '@/lib/jadwalPromoForm';
import { parseMoney } from '@/lib/promoForm';
import type { FormState } from '@/lib/userForm';
import { formatDate, formatNumber } from '@/utils/formatters';
import { FormMessage, SubmitButton } from './AuthForms';
import { Modal } from './Modal';

const num = (n: number | null) => (n ? formatNumber(n) : '');
const cell = (n: number) => (n ? formatNumber(n) : <span className="muted-small">-</span>);
const upText = (v: { alamat: number; box: number }) => {
  const up = promoUpsell(v);
  return up === null ? '' : formatNumber(up, 2);
};

type Filter<T extends string> = 'all' | T;

/** Halaman CRUD jadwal promo: rekap capaian per produk, tabel promo per tanggal, popup tambah/edit. */
export function JadwalPromoManager({ month, records, defaultTanggal }: { month: string; records: JadwalPromoRecord[]; defaultTanggal: string }) {
  const [produk, setProduk] = useState<Filter<JpProduct>>('all');
  const [query, setQuery] = useState('');
  const [editor, setEditor] = useState<{ record: JadwalPromoRecord | null; key: number } | null>(null);
  const [flash, setFlash] = useState('');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadKey, setUploadKey] = useState(0);

  const q = query.trim().toLowerCase();
  const shown = records.filter(
    (r) => (produk === 'all' || r.produk === produk) && (!q || `${r.promo} ${r.program} ${r.peruntukan} ${r.keterangan} ${r.evaluasi}`.toLowerCase().includes(q)),
  );
  const rekap = JP_PRODUCTS.map((p) => {
    const list = records.filter((r) => r.produk === p.code);
    return { ...p, count: list.length, ...sumCapaian(list) };
  }).filter((p) => p.count);
  const total = sumCapaian(rekap);

  const openEditor = (record: JadwalPromoRecord | null) => {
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
            <select className="dropdown-select" value={produk} onChange={(e) => setProduk(e.currentTarget.value as Filter<JpProduct>)}>
              <option value="all">Semua produk</option>
              {JP_PRODUCTS.map((p) => (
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
              <input className="input-text" value={query} onChange={(e) => setQuery(e.currentTarget.value)} placeholder="Promo, peruntukan, evaluasi..." />
            </div>
          </label>
          <div className="promo-toolbar-actions">
            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                setUploadKey((k) => k + 1);
                setUploadOpen(true);
              }}
            >
              <Upload size={15} /> Upload File
            </button>
            <a className="btn-ghost" href={`/api/export/jadwal-promo?bulan=${month}`}>
              <Download size={15} /> Export
            </a>
            <button type="button" className="btn-primary-gradient" onClick={() => openEditor(null)}>
              <Plus size={15} /> Tambah Promo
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
            <strong>Rekap capaian per produk</strong> · klik produk untuk menyaring
          </span>
        </div>
        <div className="table-wrapper">
          <table className="data-table compact promo-table">
            <thead>
              <tr>
                <th>Produk</th>
                <th className="num">Promo</th>
                <th className="num">Alamat</th>
                <th className="num">Box</th>
                <th className="num">Up Sell</th>
              </tr>
            </thead>
            <tbody>
              {rekap.length === 0 && (
                <tr>
                  <td colSpan={5} className="empty">
                    Belum ada jadwal promo bulan ini.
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
                  <td className="num">{p.count}</td>
                  <td className="num">{cell(p.alamat)}</td>
                  <td className="num">{cell(p.box)}</td>
                  <td className="num">{upText(p)}</td>
                </tr>
              ))}
            </tbody>
            {rekap.length > 0 && (
              <tfoot>
                <tr>
                  <th>Total</th>
                  <td className="num">{records.length}</td>
                  <td className="num">{cell(total.alamat)}</td>
                  <td className="num">{cell(total.box)}</td>
                  <td className="num">{upText(total)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

      <section className="table-card">
        <div className="table-toolbar">
          <span>
            <strong>Jadwal promo</strong>
            {produk !== 'all' && ` · ${jpProductLabel(produk)}`} · {shown.length} promo
          </span>
        </div>
        <div className="table-wrapper">
          <table className="data-table compact promo-table">
            <thead>
              <tr>
                <th>Mulai Blast</th>
                <th>Produk</th>
                <th>Jenis / Hadiah Promo</th>
                <th>Peruntukan</th>
                <th className="num">Bonus</th>
                <th className="num">Alamat</th>
                <th className="num">Box</th>
                <th className="num">Up Sell</th>
                <th>Value Creation</th>
                <th>Evaluasi</th>
                <th className="num">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {shown.length === 0 && (
                <tr>
                  <td colSpan={11} className="empty">
                    Belum ada promo yang cocok. Klik <strong>Tambah Promo</strong>.
                  </td>
                </tr>
              )}
              {shown.map((r) => {
                const label = `${jpProductLabel(r.produk)}: ${r.promo.slice(0, 40)}`;
                return (
                  <tr key={r.id}>
                    <td className="nowrap strong">{r.tanggal ? formatDate(r.tanggal) : <span className="pill tone-info">All day</span>}</td>
                    <td className="nowrap">{jpProductLabel(r.produk)}</td>
                    <td className="respon-text">
                      {r.promo}
                      {r.program && <div className="muted-small">Program: {r.program}</div>}
                      {r.jadwalDesain && <div className="muted-small">Desain & CW: {r.jadwalDesain}</div>}
                    </td>
                    <td className="respon-text">
                      {r.peruntukan || <span className="muted-small">-</span>}
                      {r.dataBulan && <div className="muted-small">Data: {r.dataBulan}</div>}
                    </td>
                    <td className="num nowrap">
                      {r.jumlahBonus === null ? (
                        <span className="muted-small">-</span>
                      ) : (
                        <>
                          {formatNumber(r.jumlahBonus)}
                          {r.sisaBonus !== null && <div className="muted-small" title="Sisa bonus dari bulan sebelumnya">sisa bln lalu {formatNumber(r.sisaBonus)}</div>}
                        </>
                      )}
                    </td>
                    <td className="num">{cell(r.alamat)}</td>
                    <td className="num">{cell(r.box)}</td>
                    <td className="num">{upText(r)}</td>
                    <td>
                      <div className="chip-list">
                        {r.valueCreation.length ? r.valueCreation.map((v) => <span key={v} className="pill">{v}</span>) : <span className="muted-small">-</span>}
                      </div>
                    </td>
                    <td className="respon-text">
                      {r.evaluasi || <span className="muted-small">-</span>}
                      {r.keterangan && <div className="muted-small">{r.keterangan}</div>}
                    </td>
                    <td>
                      <div className="row-actions">
                        <button type="button" className="icon-link" onClick={() => openEditor(r)} title="Edit" aria-label={`Edit promo ${label}`}>
                          <Pencil size={15} />
                        </button>
                        <form
                          action={deleteJadwalPromoAction}
                          onSubmit={(e) => {
                            if (!confirm(`Hapus promo ${label}?`)) e.preventDefault();
                          }}
                        >
                          <input type="hidden" name="id" value={r.id} />
                          <button type="submit" className="icon-link danger" title="Hapus" aria-label={`Hapus promo ${label}`}>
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

      <Modal open={uploadOpen} onClose={() => setUploadOpen(false)} title="Upload Jadwal Promo">
        <UploadPromoForm key={uploadKey} month={month} />
      </Modal>
      <Modal open={!!editor} onClose={() => setEditor(null)} title={editor?.record ? 'Edit Jadwal Promo' : 'Tambah Jadwal Promo'}>
        {editor && (
          <JadwalPromoForm
            key={editor.key}
            record={editor.record}
            month={month}
            defaultTanggal={defaultTanggal}
            defaultProduk={produk === 'all' ? 'GM' : produk}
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

function JadwalPromoForm({
  record,
  month,
  defaultTanggal,
  defaultProduk,
  onCancel,
  onSaved,
}: {
  record: JadwalPromoRecord | null;
  month: string;
  defaultTanggal: string;
  defaultProduk: JpProduct;
  onCancel: () => void;
  onSaved: (msg: string) => void;
}) {
  const [allDay, setAllDay] = useState(record ? !record.tanggal : false);
  const [alamat, setAlamat] = useState(num(record?.alamat ?? 0));
  const [box, setBox] = useState(num(record?.box ?? 0));
  const [state, action] = useActionState(async (prev: FormState, fd: FormData) => {
    const result = await saveJadwalPromo(prev, fd);
    if (result?.ok) onSaved(result.ok);
    return result;
  }, undefined);
  const up = upText({ alamat: parseMoney(alamat), box: parseMoney(box) });

  return (
    <form action={action} className="auth-form">
      {record && <input type="hidden" name="id" value={record.id} />}
      <div className="form-row">
        <label className="field">
          <span>Tanggal Mulai Blast</span>
          {allDay ? (
            <input className="input-text" type="month" name="bulan" defaultValue={record?.bulan ?? month} required />
          ) : (
            <input className="input-text" type="date" name="tanggal" defaultValue={record?.tanggal || defaultTanggal} required />
          )}
        </label>
        <label className="check-field promo-allday">
          <input type="checkbox" name="all_day" value="1" checked={allDay} onChange={(e) => setAllDay(e.currentTarget.checked)} />
          <span>Promo all day (berlaku sebulan, tanpa tanggal)</span>
        </label>
      </div>

      <div className="field">
        <span>{record ? 'Produk' : 'Produk (boleh pilih lebih dari satu)'}</span>
        {record ? (
          <select className="dropdown-select" name="produk" defaultValue={record.produk}>
            {JP_PRODUCTS.map((p) => (
              <option key={p.code} value={p.code}>
                {p.label}
              </option>
            ))}
          </select>
        ) : (
          <div className="chip-list">
            {JP_PRODUCTS.map((p) => (
              <label key={p.code} className="check-field">
                <input type="checkbox" name="produk" value={p.code} defaultChecked={p.code === defaultProduk} />
                <span>{p.label}</span>
              </label>
            ))}
          </div>
        )}
      </div>

      <label className="field">
        <span>Jenis / Hadiah Promo</span>
        <textarea className="input-text" name="promo" rows={2} maxLength={300} defaultValue={record?.promo ?? ''} placeholder="mis. Promo beli 3 cashback 10.000 diskon ongkir" required />
      </label>
      <div className="form-row">
        <label className="field">
          <span>Program</span>
          <input className="input-text" name="program" maxLength={200} defaultValue={record?.program ?? ''} placeholder="mis. Twindate, Pay day" />
        </label>
        <label className="field">
          <span>Peruntukan</span>
          <input className="input-text" name="peruntukan" maxLength={300} defaultValue={record?.peruntukan ?? ''} placeholder="mis. RO 1 all data (Okt 1-15)" />
        </label>
      </div>
      <div className="form-row">
        <label className="field">
          <span>Data Bulan</span>
          <input className="input-text" name="data_bulan" maxLength={100} defaultValue={record?.dataBulan ?? ''} placeholder="mis. Juli - September" />
        </label>
        <label className="field">
          <span>Jadwal Order Desain & CW</span>
          <input className="input-text" name="jadwal_desain" maxLength={200} defaultValue={record?.jadwalDesain ?? ''} />
        </label>
      </div>

      <div className="promo-fields">
        <label className="field">
          <span>Jumlah Bonus</span>
          <input className="input-text num" name="jumlah_bonus" inputMode="numeric" defaultValue={num(record?.jumlahBonus ?? null)} placeholder="-" />
        </label>
        <label className="field">
          <span title="Sisa bonus dari bulan sebelumnya yang dibawa ke bulan ini">Sisa Bonus Bulan Lalu</span>
          <input className="input-text num" name="sisa_bonus" inputMode="numeric" defaultValue={num(record?.sisaBonus ?? null)} placeholder="-" />
        </label>
        <label className="field">
          <span>Capaian Alamat</span>
          <input className="input-text num" name="alamat" inputMode="numeric" value={alamat} onChange={(e) => setAlamat(num(parseMoney(e.currentTarget.value)))} placeholder="0" />
        </label>
        <label className="field">
          <span>Capaian Box</span>
          <input className="input-text num" name="box" inputMode="numeric" value={box} onChange={(e) => setBox(num(parseMoney(e.currentTarget.value)))} placeholder="0" />
        </label>
        <div className="field">
          <span>Up Sell</span>
          <div className="nomor-day-note strong">{up || '-'}</div>
        </div>
      </div>

      <div className="field">
        <span>Value Creation</span>
        <div className="chip-list">
          {VALUE_CREATION.map((v) => (
            <label key={v} className="check-field">
              <input type="checkbox" name="value_creation" value={v} defaultChecked={record?.valueCreation.includes(v)} />
              <span>{v}</span>
            </label>
          ))}
        </div>
      </div>
      <label className="field">
        <span>Keterangan</span>
        <input className="input-text" name="keterangan" maxLength={500} defaultValue={record?.keterangan ?? ''} />
      </label>
      <label className="field">
        <span>Evaluasi</span>
        <textarea className="input-text" name="evaluasi" rows={2} maxLength={500} defaultValue={record?.evaluasi ?? ''} placeholder="mis. BERHASIL, upsell 3,6 tercapai" />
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

/** Upload file Excel / CSV jadwal promo; bulan yang ada di file diganti isinya. */
function UploadPromoForm({ month }: { month: string }) {
  const [state, action] = useActionState(uploadJadwalPromo, undefined);
  return (
    <form action={action} className="auth-form">
      <input type="hidden" name="bulan" value={month} />
      <p className="muted-small">
        Isi jadwal promo sebulan di Excel / Google Sheet (download sebagai .xlsx atau .csv), lalu upload di sini. Kolom dikenali dari judulnya,
        jadi urutannya bebas. Promo semua bulan yang ada di file <strong>menggantikan</strong> isi bulan tsb, jadi upload ulang tidak membuat data dobel.
      </p>
      <a className="link" href={`/api/export/jadwal-promo?template=1&bulan=${month}`}>
        <FileSpreadsheet size={14} /> Download template Excel
      </a>
      <label className="field">
        <span>File (.xlsx / .csv)</span>
        <input className="input-text" type="file" name="file" accept=".xlsx,.csv,text/csv" required />
      </label>
      <ul className="muted-small upload-hints">
        <li>
          <strong>Tanggal Mulai Blast</strong>: tanggal (mis. 05/12/2026 atau 5 Desember 2026), atau tulis &quot;All day&quot; untuk promo sebulan penuh.
        </li>
        <li>
          <strong>Produk</strong>: Gamamilk, Premium, Plus, Sereal, G&apos;Nait, Pheno Body. Beberapa produk dipisah koma, atau &quot;Semua&quot;.
        </li>
      </ul>
      <FormMessage state={state} />
      <SubmitButton pending="Mengupload...">Upload</SubmitButton>
    </form>
  );
}
