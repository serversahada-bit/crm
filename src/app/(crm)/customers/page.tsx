import { Suspense } from 'react';
import { getScopedView } from '@/lib/scope';
import { connection } from 'next/server';
import Form from 'next/form';
import Link from 'next/link';
import { Download, MessageCircle, Search, StickyNote, X } from 'lucide-react';
import { noteSummaries } from '@/lib/customerNotes';
import { RECENT_BUY_DAYS, START_DATE } from '@/lib/config';
import { todayWib } from '@/lib/laporanOtomatis';
import { RangeFilter } from '@/components/RangeFilter';
import { dataYears, periodeOf } from '@/lib/dataset';
import { crmOptions, csOptions, filterCustomers, readCustomerFilters, SORTS } from '@/lib/customerQuery';
import { CUSTOMER_SOURCES, DEFAULT_PRODUCT_FILTER, PRODUCT_LABEL, waLink } from '@/lib/normalize';
import { listTeam } from '@/lib/pembagian';
import { intParam, param, SearchParams, withParams } from '@/lib/params';
import { SEGMENTS } from '@/lib/rfm';
import { Empty, LoadingBlock, PageHeader, Pagination, ProductSelect, SegmentBadge, StatusBadge } from '@/components/ui';
import { AutoSubmitSearch, AutoSubmitSelect } from '@/components/ShellControls';
import { FilterPopup } from '@/components/FilterPopup';
import { PageTabs } from '@/components/PageTabs';
import { CUSTOMER_TABS } from './tabs';
import { formatDate, formatDays, formatNumber, formatPhone, formatRupiah } from '@/utils/formatters';

const PAGE_SIZE = 50;

// Param yang diatur dari popup Filter (dipakai untuk tombol reset).
const POPUP_PARAMS = ['segmen', 'periode', 'status', 'tipe', 'sumber', 'tahun', 'dasar', 'cs', 'crm', 'kota', 'catatan'];
const CATATAN_OPTIONS = [
  { value: '', label: 'Semua' },
  { value: 'ada', label: 'Ada catatan' },
  { value: 'tanpa', label: 'Belum ada catatan' },
];
const STATUS_OPTIONS = [
  { value: '', label: 'Semua' },
  { value: 'Aktif', label: 'Aktif (≤ 60 hari)' },
  { value: 'Pasif', label: 'Pasif (61-180 hari)' },
  { value: 'Churn', label: 'Churn (> 180 hari)' },
];
const TIPE_OPTIONS = [
  { value: '', label: 'Semua' },
  { value: 'ro', label: 'Sudah RO (≥ 2x)' },
  { value: 'sekali', label: 'Baru 1x beli' },
  { value: 'retur', label: 'Pernah retur / gagal kirim' },
];
const DASAR_OPTIONS = [
  { value: '', label: 'Order pertama (customer baru)' },
  { value: 'beli', label: 'Ada order di bulan itu' },
  { value: 'terakhir', label: 'Order terakhir' },
];

export default function CustomersPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <>
      <PageHeader
        title="Data Customer"
        description="Semua customer 2023 - sekarang: nomor telepon, riwayat pembelian, jumlah RO, dan segmen RFM."
      />
      <PageTabs tabs={CUSTOMER_TABS} active="/customers" />
      <Suspense fallback={<LoadingBlock />}>
        <CustomerTable searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function CustomerTable({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await connection(); // dihitung per request: memakai tanggal hari ini (filter rentang)
  const sp = await searchParams;
  const produk = param(sp, 'produk', DEFAULT_PRODUCT_FILTER);
  const f = readCustomerFilters(sp);
  const { ds, view } = await getScopedView(produk, param(sp, 'periode'));
  const periode = view.range ? (view.year ? String(view.year) : periodeOf(view.range)) : '';
  const periodeLabel = view.year ? String(view.year) : view.range ? `${formatDate(view.range.dari)} - ${formatDate(view.range.sampai)}` : '';
  const years = dataYears(ds);
  const team = (await listTeam()).map((m) => m.nama);
  const notes = await noteSummaries();
  const rows = filterCustomers(view, f, notes);
  // Daftar segmen tanpa customer yang baru beli produk lain / di tahun berikutnya (lihat RECENT_BUY_DAYS).
  const hiddenRecent = f.segmen && f.baru !== 'ikut' ? filterCustomers(view, { ...f, baru: 'ikut' }, notes).length - rows.length : 0;
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const page = Math.min(intParam(sp, 'page', 1), totalPages);
  const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const exportHref = withParams('/api/export/customers', sp, { page: null, produk });
  // Form dipasang ulang tiap URL berubah supaya isi field ikut nilai filter terbaru (mis. setelah chip dihapus).
  // Kecuali kata kunci cari: kolom itu menerapkan filter sambil diketik, jadi tidak boleh dipasang ulang (fokus hilang); nilainya disamakan sendiri.
  const formKey = new URLSearchParams(
    Object.entries(sp).flatMap(([k, v]) => (k === 'q' || k === 'page' ? [] : [[k, String(Array.isArray(v) ? v[0] : (v ?? ''))]])),
  ).toString();
  const resetHref = withParams('/customers', sp, Object.fromEntries([...POPUP_PARAMS, 'page', 'baru'].map((k) => [k, null])));
  const optLabel = (opts: { value: string; label: string }[], v: string) => opts.find((o) => o.value === v)?.label ?? v;
  const chipDefs: [string, string, Record<string, null>?][] = [
    ['segmen', f.segmen && `Segmen: ${SEGMENTS.find((s) => s.id === f.segmen)?.label ?? f.segmen}`],
    ['periode', periode && `Periode RFM: ${periodeLabel}`],
    ['status', f.status && `Status: ${f.status}`],
    ['tipe', f.tipe && optLabel(TIPE_OPTIONS, f.tipe)],
    ['sumber', f.sumber && `Sumber: ${optLabel(CUSTOMER_SOURCES, f.sumber)}`],
    ['tahun', f.tahun && `Pertama beli: ${f.tahun}`],
    ['dasar', f.dari && f.dasar && `Rentang tanggal: ${optLabel(DASAR_OPTIONS, f.dasar).toLowerCase()}`],
    ['cs', f.cs && `CS: ${f.cs}`],
    ['crm', f.crm && `CRM: ${f.crm}`],
    ['kota', f.kota && `Kota: ${f.kota}`],
    ['catatan', f.catatan && optLabel(CATATAN_OPTIONS, f.catatan)],
  ];
  const chips = chipDefs
    .filter(([, label]) => label)
    .map(([key, label, extra]) => ({ key, label, href: withParams('/customers', sp, { [key]: null, page: null, ...extra }) }));

  return (
    <>
    <div className="table-card">
      <RangeFilter
        path="/customers"
        sp={sp}
        range={f.dari ? { dari: f.dari, sampai: f.sampai } : { dari: START_DATE, sampai: todayWib() }}
        today={todayWib()}
        allFrom={START_DATE}
        note={f.dari ? `customer dengan ${optLabel(DASAR_OPTIONS, f.dasar).toLowerCase()} di rentang ini` : 'semua customer'}
      />
      <Form key={formKey} action="" className="filter-bar boxed">
        {f.dari && <input type="hidden" name="dari" value={f.dari} />}
        {f.sampai && <input type="hidden" name="sampai" value={f.sampai} />}
        <label className="field grow">
          <span>Cari</span>
          <div className="input-icon">
            <Search size={15} />
            <AutoSubmitSearch name="q" defaultValue={f.q} placeholder="Nama atau no. HP..." />
          </div>
        </label>
        <ProductSelect value={produk} />
        <label className="field">
          <span>Urutkan</span>
          <AutoSubmitSelect name="sort" defaultValue={f.sort}>
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </AutoSubmitSelect>
        </label>
        <FilterPopup count={chips.length} resetHref={resetHref} title="Filter customer">
          <label className="field">
            <span>Segmen RFM</span>
            <select className="dropdown-select" name="segmen" defaultValue={f.segmen}>
              <option value="">Semua segmen</option>
              {SEGMENTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Periode RFM</span>
            <select className="dropdown-select" name="periode" defaultValue={periode}>
              <option value="">Semua (2023 - sekarang)</option>
              {periode && !view.year && <option value={periode}>Rentang {periodeLabel}</option>}
              {years.map((y) => (
                <option key={y} value={y}>
                  Order tahun {y}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Status</span>
            <select className="dropdown-select" name="status" defaultValue={f.status}>
              {STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Tipe</span>
            <select className="dropdown-select" name="tipe" defaultValue={f.tipe}>
              {TIPE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Sumber</span>
            <select className="dropdown-select" name="sumber" defaultValue={f.sumber}>
              <option value="">Semua sumber</option>
              {CUSTOMER_SOURCES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Pertama beli</span>
            <select className="dropdown-select" name="tahun" defaultValue={f.tahun}>
              <option value="">Semua tahun</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Rentang tanggal berdasarkan</span>
            <select className="dropdown-select" name="dasar" defaultValue={f.dasar}>
              {DASAR_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>CS terakhir</span>
            <select className="dropdown-select" name="cs" defaultValue={f.cs}>
              <option value="">Semua CS</option>
              {csOptions(view).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>CRM</span>
            <select className="dropdown-select" name="crm" defaultValue={f.crm}>
              <option value="">Semua CRM</option>
              {crmOptions(view, team).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Catatan</span>
            <select className="dropdown-select" name="catatan" defaultValue={f.catatan}>
              {CATATAN_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Kota</span>
            <input className="input-text" name="kota" defaultValue={f.kota} placeholder="mis. Bekasi" />
          </label>
        </FilterPopup>
      </Form>

      {chips.length > 0 && (
        <div className="filter-chips">
          {chips.map((c) => (
            <Link key={c.key} className="filter-chip" href={c.href} title="Hapus filter ini">
              {c.label} <X size={13} />
            </Link>
          ))}
          <Link className="link muted-small" href={resetHref}>
            Hapus semua
          </Link>
        </div>
      )}

      <div className="table-toolbar">
        <span>
          <strong>{formatNumber(rows.length)}</strong> customer ditemukan
        </span>
        <a className="btn-ghost" href={exportHref}>
          <Download size={15} /> Export Excel
        </a>
      </div>

      {f.dari && (
        <div className="note">
          <span>
            Kolom Order dan Total belanja di sini dihitung seumur hidup customer. Untuk peringkat pembelian di rentang ini saja, buka{' '}
            <Link className="link" href={`/customers/top?dari=${f.dari}&sampai=${f.sampai}&produk=${produk}`}>
              Top Customer
            </Link>
            .
          </span>
        </div>
      )}
      {hiddenRecent > 0 && (
        <div className="note">
          <span>
            {formatNumber(hiddenRecent)} customer segmen ini tidak ditampilkan (juga tidak ikut Excel) karena sudah beli lagi dalam{' '}
            {RECENT_BUY_DAYS} hari terakhir: produk lain{periode ? ` atau setelah periode ${periodeLabel}` : ''}. Mereka tidak perlu di-blast.{' '}
            <Link className="link" href={withParams('/customers', sp, { baru: 'ikut', page: null })}>
              Tampilkan juga
            </Link>
          </span>
        </div>
      )}
      {f.segmen && f.baru === 'ikut' && (
        <div className="note">
          <span>
            Customer yang baru beli ({RECENT_BUY_DAYS} hari terakhir) ikut ditampilkan; cek kolom &quot;Order Terakhir (Semua Produk)&quot; sebelum blast.{' '}
            <Link className="link" href={withParams('/customers', sp, { baru: null, page: null })}>
              Sembunyikan lagi
            </Link>
          </span>
        </div>
      )}

      {pageRows.length === 0 ? (
        <Empty>Tidak ada customer yang cocok dengan filter.</Empty>
      ) : (
        <div className="table-wrapper">
          <table className="data-table compact">
            <thead>
              <tr>
                <th>Customer</th>
                <th>No. HP</th>
                <th>Kota</th>
                <th>Pertama beli</th>
                <th>Terakhir beli</th>
                <th className="num">Order</th>
                <th className="num">RO</th>
                <th className="num">Total belanja</th>
                <th>Produk terakhir</th>
                <th>CS terakhir</th>
                <th>CRM</th>
                <th>Segmen</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((c) => {
                const note = notes.get(c.phone);
                return (
                <tr key={c.phone} className={note ? 'row-note' : undefined}>
                  <td>
                    <Link className={`link strong${note ? ' has-note' : ''}`} href={`/customers/${c.phone}?produk=${produk}`}>
                      {c.name}
                    </Link>
                    {note && (
                      <div className="note-snippet" title={note.count > 1 ? `${note.count} catatan. Terbaru: ${note.last}` : note.last}>
                        <StickyNote size={12} />
                        <span className="note-snippet-text">{note.last}</span>
                        {note.count > 1 && <span className="note-snippet-more">+{note.count - 1}</span>}
                      </div>
                    )}
                    {c.returs > 0 && (
                      <div>
                        <span className="pill tone-danger" title="Order retur / gagal kirim tidak dihitung sebagai pembelian">
                          {c.returs}x retur
                        </span>
                      </div>
                    )}
                  </td>
                  <td className="nowrap">
                    <a className="wa" href={waLink(c.phone)} target="_blank" rel="noreferrer" title="Chat WhatsApp">
                      <MessageCircle size={14} /> {formatPhone(c.phone)}
                    </a>
                  </td>
                  <td>{c.kota || '-'}</td>
                  <td className="nowrap">{formatDate(c.firstDate)}</td>
                  <td className="nowrap">
                    {formatDate(c.lastDate)}
                    <div className="muted-small">{formatDays(c.recency)} lalu</div>
                  </td>
                  <td className="num">{c.orders}</td>
                  <td className="num">{c.ro}</td>
                  <td className="num nowrap">{formatRupiah(c.spend)}</td>
                  <td>{PRODUCT_LABEL[c.lastProduct]}</td>
                  <td>{c.lastCs}</td>
                  <td>{c.crm || '-'}</td>
                  <td>
                    <SegmentBadge segment={c.segment} />
                  </td>
                  <td>
                    <StatusBadge status={c.status} />
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={page} totalPages={totalPages} href={(p) => withParams('/customers', sp, { page: p })} />
    </div>
    </>
  );
}
