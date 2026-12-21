import { Suspense } from 'react';
import { getScopedView } from '@/lib/scope';
import { connection } from 'next/server';
import Form from 'next/form';
import Link from 'next/link';
import { Building2, MapPin, Search, Users, Wallet } from 'lucide-react';
import { periodeOf } from '@/lib/dataset';
import { START_DATE } from '@/lib/config';
import { todayWib } from '@/lib/laporanOtomatis';
import { readRange } from '@/lib/range';
import { RangeFilter } from '@/components/RangeFilter';
import { DEFAULT_PRODUCT_FILTER, PRODUCT_FILTERS } from '@/lib/normalize';
import { intParam, param, SearchParams, withParams } from '@/lib/params';
import { acquisitionChannels, cityStats, CityStat } from '@/lib/summary';
import { AutoSubmitSelect } from '@/components/ShellControls';
import { Empty, Kpi, LoadingBlock, PageHeader, Pagination, ProductSelect } from '@/components/ui';
import { formatCompactRupiah, formatNumber, formatPercent, formatRupiah } from '@/utils/formatters';

export default function KotaPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <>
      <PageHeader
        title="Penjualan per Kota"
        description="Semua kota dari data penjualan: jumlah customer, customer RO, order, box, dan omzet. Order batal / retur tidak dihitung."
      />
      <Suspense fallback={<LoadingBlock label="Memuat data kota..." />}>
        <Kota searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const PAGE_SIZE = 50;

const SORTS: { value: string; label: string; key: (s: CityStat) => number }[] = [
  { value: 'customer', label: 'Customer terbanyak', key: (s) => s.customers },
  { value: 'omzet', label: 'Omzet terbesar', key: (s) => s.omzet },
  { value: 'order', label: 'Order terbanyak', key: (s) => s.orders },
  { value: 'ro', label: 'Customer RO terbanyak', key: (s) => s.repeaters },
  { value: 'rasio', label: '% RO tertinggi (min. 20 customer)', key: (s) => (s.customers >= 20 ? s.repeaters / s.customers : -1) },
];

async function Kota({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await connection(); // dihitung per request: memakai tanggal hari ini (filter rentang)
  const sp = await searchParams;
  const produk = param(sp, 'produk', DEFAULT_PRODUCT_FILTER);
  const q = param(sp, 'q').trim().toLowerCase();
  const provinsi = param(sp, 'provinsi');
  const urut = SORTS.find((s) => s.value === param(sp, 'urut')) ?? SORTS[0];
  // Rentang order: customer & omzet dihitung dari order di rentang ini saja. Default semua data.
  const today = todayWib();
  const range = readRange(sp, { dari: START_DATE, sampai: today });
  const { view } = await getScopedView(produk, periodeOf(range));

  const channels = acquisitionChannels(view);
  const channelParam = param(sp, 'channel');
  const channel = channels.some(([c]) => c === channelParam) ? channelParam : '';
  const all = cityStats(view, channel);
  const provinces = [...new Set(all.map((s) => s.provinsi).filter(Boolean))].sort();
  const shown = all
    .filter((s) => (!q || s.kota.toLowerCase().includes(q)) && (!provinsi || s.provinsi === provinsi))
    .sort((a, b) => urut.key(b) - urut.key(a) || b.customers - a.customers);
  const totalCustomers = all.reduce((s, c) => s + c.customers, 0);
  const totalOmzet = all.reduce((s, c) => s + c.omzet, 0);
  const shownCustomers = shown.reduce((s, c) => s + c.customers, 0);
  const shownOmzet = shown.reduce((s, c) => s + c.omzet, 0);
  // Ribuan kota dirender sekaligus membuat halaman berat; tampilkan per halaman.
  const totalPages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const page = Math.min(intParam(sp, 'page', 1), totalPages);
  const offset = (page - 1) * PAGE_SIZE;
  const productLabel = PRODUCT_FILTERS.find((p) => p.value === produk)?.label ?? '';
  const scope = `Customer ${productLabel}${channel ? ` dari ${channel}` : ''}`;

  return (
    <>
      <RangeFilter path="/kota" sp={sp} range={range} today={today} allFrom={START_DATE} note="customer yang order di rentang ini">
        <Form action="" className="filter-bar">
          <input type="hidden" name="dari" value={range.dari} />
          <input type="hidden" name="sampai" value={range.sampai} />
          <ProductSelect value={produk} />
          <label className="field">
            <span>Channel akuisisi</span>
            <AutoSubmitSelect name="channel" defaultValue={channel}>
              <option value="">Semua channel</option>
              {channels.map(([c, n]) => (
                <option key={c} value={c}>
                  {c} ({formatNumber(n)})
                </option>
              ))}
            </AutoSubmitSelect>
          </label>
          <label className="field grow">
            <span>Cari kota</span>
            <div className="input-icon">
              <Search size={15} />
              <input className="input-text" name="q" defaultValue={param(sp, 'q')} placeholder="mis. Bekasi, Semarang..." />
            </div>
          </label>
          <label className="field">
            <span>Provinsi</span>
            <AutoSubmitSelect name="provinsi" defaultValue={provinsi}>
              <option value="">Semua provinsi</option>
              {provinces.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </AutoSubmitSelect>
          </label>
          <label className="field">
            <span>Urutkan</span>
            <AutoSubmitSelect name="urut" defaultValue={urut.value}>
              {SORTS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </AutoSubmitSelect>
          </label>
          <button type="submit" className="btn-primary-gradient">
            Terapkan
          </button>
        </Form>
      </RangeFilter>

      <div className="stats-grid">
        <Kpi label="Kota" value={formatNumber(all.length)} hint={`${scope} yang alamatnya tercatat`} icon={Building2} />
        <Kpi
          label="Customer"
          value={formatNumber(totalCustomers)}
          hint={`Top 10 kota = ${formatPercent(totalCustomers ? all.slice(0, 10).reduce((s, c) => s + c.customers, 0) / totalCustomers : 0)}`}
          icon={Users}
          tone="purple"
        />
        <Kpi label="Omzet" value={formatCompactRupiah(totalOmzet)} hint={channel ? `customer dari ${channel}` : undefined} icon={Wallet} tone="emerald" />
        <Kpi
          label="Kota Teratas"
          value={all[0]?.kota.replace(/^Kota |^Kabupaten /i, '') ?? '-'}
          hint={all[0] ? `${formatNumber(all[0].customers)} customer` : undefined}
          icon={MapPin}
          tone="amber"
        />
      </div>

      <section className="table-card">
        <div className="table-toolbar">
          <span>
            <strong>{formatNumber(shown.length)}</strong> kota · {formatNumber(shownCustomers)} customer · omzet {formatCompactRupiah(shownOmzet)}
            {channel && ` · channel ${channel}`} · klik nama kota untuk melihat customernya
          </span>
        </div>
        {shown.length === 0 ? (
          <Empty>Tidak ada kota yang cocok.</Empty>
        ) : (
          <div className="table-wrapper">
            <table className="data-table compact">
              <thead>
                <tr>
                  <th className="num">No</th>
                  <th>Kota</th>
                  <th>Provinsi</th>
                  <th className="num">Customer</th>
                  <th className="num">% Customer</th>
                  <th className="num">Customer RO</th>
                  <th className="num">% RO</th>
                  <th className="num">Aktif</th>
                  <th className="num">Order</th>
                  <th className="num">Box</th>
                  <th className="num">Omzet</th>
                  <th className="num">Rata-rata / Customer</th>
                </tr>
              </thead>
              <tbody>
                {shown.slice(offset, offset + PAGE_SIZE).map((s, i) => (
                  <tr key={s.kota}>
                    <td className="num muted-small">{offset + i + 1}</td>
                    <td className="nowrap">
                      <Link className="link strong" href={withParams('/customers', {}, { produk, kota: s.kota })}>
                        {s.kota}
                      </Link>
                    </td>
                    <td>{s.provinsi || <span className="muted-small">-</span>}</td>
                    <td className="num strong">{formatNumber(s.customers)}</td>
                    <td className="num">{formatPercent(totalCustomers ? s.customers / totalCustomers : 0)}</td>
                    <td className="num">{formatNumber(s.repeaters)}</td>
                    <td className="num">{formatPercent(s.customers ? s.repeaters / s.customers : 0)}</td>
                    <td className="num">{formatNumber(s.active)}</td>
                    <td className="num">{formatNumber(s.orders)}</td>
                    <td className="num">{formatNumber(s.qty)}</td>
                    <td className="num nowrap">{formatRupiah(s.omzet)}</td>
                    <td className="num nowrap">{formatRupiah(s.customers ? Math.round(s.omzet / s.customers) : 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} totalPages={totalPages} href={(p) => withParams('/kota', sp, { page: p })} />
      </section>

      <p className="muted-small">
        Penulisan kota yang hanya beda huruf besar/kecil sudah digabung (mis. &quot;KOTA BEKASI&quot; = &quot;Kota Bekasi&quot;). &quot;Bekasi&quot; tanpa
        keterangan kota/kabupaten tetap dipisah karena tidak bisa dipastikan.{' '}
        <Link className="link" href={withParams('/', {}, { produk: produk === DEFAULT_PRODUCT_FILTER ? null : produk })}>
          ← Kembali ke Dashboard
        </Link>
      </p>
    </>
  );
}
