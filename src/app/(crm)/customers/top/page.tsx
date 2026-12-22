import { Suspense } from 'react';
import { connection } from 'next/server';
import Form from 'next/form';
import Link from 'next/link';
import { Download, MessageCircle, Package, StickyNote, Trophy, Users, Wallet } from 'lucide-react';
import { noteSummaries } from '@/lib/customerNotes';
import { getScopedView } from '@/lib/scope';
import { START_DATE } from '@/lib/config';
import { todayWib } from '@/lib/laporanOtomatis';
import { CHANNEL_OPTIONS, LIMIT_OPTIONS, rankCustomers, readTopFilters, topCsOptions, topCustomers } from '@/lib/topCustomer';
import { PRODUCT_FILTERS, waLink } from '@/lib/normalize';
import { intParam, SearchParams, withParams } from '@/lib/params';
import { RangeFilter } from '@/components/RangeFilter';
import { PageTabs } from '@/components/PageTabs';
import { AutoSubmitSelect } from '@/components/ShellControls';
import { Empty, Kpi, LoadingBlock, PageHeader, Pagination } from '@/components/ui';
import { formatCompactRupiah, formatDate, formatNumber, formatPhone, formatRupiah } from '@/utils/formatters';
import { CUSTOMER_TABS } from '../tabs';

const PAGE_SIZE = 100;
const PATH = '/customers/top';

export default function TopCustomerPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <>
      <PageHeader
        title="Top Customer"
        description="Peringkat customer menurut total pembayaran di periode yang dipilih (bukan total seumur hidup). Jumlah transaksi, box, dan CS terakhir juga dihitung dari periode itu."
      />
      <PageTabs tabs={CUSTOMER_TABS} active={PATH} />
      <Suspense fallback={<LoadingBlock label="Menghitung peringkat..." />}>
        <TopTable searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function TopTable({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await connection(); // memakai tanggal hari ini (rentang bawaan)
  const sp = await searchParams;
  const today = todayWib();
  const f = readTopFilters(sp, today);
  const { ds, view } = await getScopedView(f.produk);
  const { list, summary, filteredCount, listTotal } = topCustomers(view, f);
  const notes = await noteSummaries();
  const csList = topCsOptions(rankCustomers(view, f.range, f.channel).rows);

  const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const page = Math.min(intParam(sp, 'page', 1), totalPages);
  const pageRows = list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const exportHref = withParams('/api/export/top-customer', sp, { page: null, dari: f.range.dari, sampai: f.range.sampai });
  const limitLabel = LIMIT_OPTIONS.find((o) => o.value === f.limitKey)?.label ?? '';
  const dataBehind = f.range.sampai > ds.refDate;
  const formKey = `${f.produk}|${f.channel}|${f.cs}|${f.limitKey}|${f.range.dari}|${f.range.sampai}`;

  return (
    <>
      <div className="stats-grid">
        <Kpi label="Customer Belanja" value={formatNumber(summary.customers)} hint={`${formatNumber(summary.trx)} transaksi di periode ini`} icon={Users} />
        <Kpi label="Total Pembayaran" value={formatCompactRupiah(summary.total)} hint="Semua customer di periode ini" icon={Wallet} tone="emerald" />
        <Kpi label="Total Box" value={formatNumber(summary.box)} hint="Semua customer di periode ini" icon={Package} tone="amber" />
        <Kpi
          label={`Pembayaran ${limitLabel}`}
          value={formatCompactRupiah(listTotal)}
          hint={summary.total ? `${formatNumber((listTotal / summary.total) * 100, 1)}% dari total pembayaran` : undefined}
          icon={Trophy}
          tone="purple"
        />
      </div>

      <div className="table-card">
        <RangeFilter path={PATH} sp={sp} range={f.range} today={today} allFrom={START_DATE} note="order di rentang ini">
          <Form key={formKey} action="" className="filter-bar">
            <input type="hidden" name="dari" value={f.range.dari} />
            <input type="hidden" name="sampai" value={f.range.sampai} />
            <label className="field">
              <span>Produk</span>
              <AutoSubmitSelect name="produk" defaultValue={f.produk}>
                {PRODUCT_FILTERS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </AutoSubmitSelect>
            </label>
            <label className="field">
              <span>Channel</span>
              <AutoSubmitSelect name="channel" defaultValue={f.channel}>
                {CHANNEL_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </AutoSubmitSelect>
            </label>
            <label className="field">
              <span>CS terakhir</span>
              <AutoSubmitSelect name="cs" defaultValue={f.cs}>
                <option value="">Semua CS</option>
                {csList.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </AutoSubmitSelect>
            </label>
            <label className="field">
              <span>Tampilkan</span>
              <AutoSubmitSelect name="top" defaultValue={f.limitKey}>
                {LIMIT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </AutoSubmitSelect>
            </label>
          </Form>
        </RangeFilter>

        {dataBehind && (
          <div className="note">
            <span>
              Order terakhir yang sudah masuk sistem tanggal <strong>{formatDate(ds.refDate)}</strong>. Order sesudahnya belum ikut dihitung, jadi angka bisa
              lebih kecil dibanding rekap dari sumber lain (mis. export POS terbaru).
            </span>
          </div>
        )}

        <div className="table-toolbar">
          <span>
            <strong>{formatNumber(list.length)}</strong> dari {formatNumber(filteredCount)} customer · {formatDate(f.range.dari)} - {formatDate(f.range.sampai)}
          </span>
          <a className="btn-ghost" href={exportHref}>
            <Download size={15} /> Export Excel
          </a>
        </div>

        {pageRows.length === 0 ? (
          <Empty>Tidak ada order di periode dan filter ini.</Empty>
        ) : (
          <div className="table-wrapper">
            <table className="data-table compact">
              <thead>
                <tr>
                  <th className="num">#</th>
                  <th>Customer</th>
                  <th>No. HP</th>
                  <th>CS terakhir</th>
                  <th className="num">Transaksi</th>
                  <th className="num">Box</th>
                  <th className="num">Total pembayaran</th>
                  <th>Provinsi</th>
                  <th>Transaksi terakhir</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((r) => {
                  const note = notes.get(r.phone);
                  return (
                  <tr key={r.phone} className={note ? 'row-note' : undefined}>
                    <td className="num strong">{r.rank}</td>
                    <td>
                      <Link className={`link strong${note ? ' has-note' : ''}`} href={`/customers/${r.phone}?produk=${f.produk}`}>
                        {r.name || '-'}
                      </Link>
                      {note && (
                        <div className="note-snippet" title={note.count > 1 ? `${note.count} catatan. Terbaru: ${note.last}` : note.last}>
                          <StickyNote size={12} />
                          <span className="note-snippet-text">{note.last}</span>
                          {note.count > 1 && <span className="note-snippet-more">+{note.count - 1}</span>}
                        </div>
                      )}
                      {r.customerSince && <div className="muted-small">Customer sejak {formatDate(r.customerSince)}</div>}
                    </td>
                    <td className="nowrap">
                      <a className="wa" href={waLink(r.phone)} target="_blank" rel="noreferrer" title="Chat WhatsApp">
                        <MessageCircle size={14} /> {formatPhone(r.phone)}
                      </a>
                    </td>
                    <td>{r.lastCs || '-'}</td>
                    <td className="num">
                      {r.trx}
                      {r.days !== r.trx && <div className="muted-small" title="Beberapa order di hari yang sama dihitung 1 kali beli">{r.days} hari beli</div>}
                    </td>
                    <td className="num">{formatNumber(r.box)}</td>
                    <td className="num nowrap strong">{formatRupiah(r.total)}</td>
                    <td>{r.provinsi || '-'}</td>
                    <td className="nowrap">{formatDate(r.lastDate)}</td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} totalPages={totalPages} href={(p) => withParams(PATH, sp, { page: p })} />
      </div>
    </>
  );
}
