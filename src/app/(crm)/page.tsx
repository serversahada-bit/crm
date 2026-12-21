import { Suspense } from 'react';
import { getScopedView } from '@/lib/scope';
import Form from 'next/form';
import Link from 'next/link';
import { connection } from 'next/server';
import { Repeat, ShieldAlert, UserCheck, Users, Wallet } from 'lucide-react';
import { monthLabel } from '@/lib/dataset';
import { listMonth } from '@/lib/jadwalPromo';
import { UpcomingPromos } from '@/components/PromoCalendar';
import { CHANNEL_CRM, DEFAULT_PRODUCT_FILTER, PRODUCT_FILTERS } from '@/lib/normalize';
import { param, SearchParams } from '@/lib/params';
import { SEGMENTS } from '@/lib/rfm';
import { cityStats, monthlyCustomers } from '@/lib/summary';
import { Card, HBars, Kpi, LoadingBlock, PageHeader, ProductSelect, SplitBars, StackedBars } from '@/components/ui';
import { formatCompactRupiah, formatDate, formatNumber, formatPercent } from '@/utils/formatters';
import { inRange, readRange, thisMonth } from '@/lib/range';
import { RangeFilter } from '@/components/RangeFilter';
import { START_DATE } from '@/lib/config';

export default function DashboardPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <>
      <PageHeader
        title="Dashboard Customer"
        description="Ringkasan customer 2023 - sekarang: akuisisi, repeat order (RO), dan kesehatan basis customer."
      />
      <Suspense fallback={<LoadingBlock />}>
        <Dashboard searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Dashboard({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  await connection(); // tanggal hari ini dihitung saat request, bukan saat prerender
  const produk = param(sp, 'produk', DEFAULT_PRODUCT_FILTER);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
  const [{ ds, view }, promos] = await Promise.all([getScopedView(produk), listMonth(today.slice(0, 7))]);
  const cs = view.customers;

  const repeaters = cs.filter((c) => c.orders > 1).length;
  const active = cs.filter((c) => c.status === 'Aktif').length;
  const omzet = cs.reduce((s, c) => s + c.spend, 0);
  const productLabel = PRODUCT_FILTERS.find((p) => p.value === produk)?.label ?? '';

  // Customer unik per bulan: baru vs RO (di-cache sampai data dimuat ulang).
  const months = monthlyCustomers(view);
  const shortLabel = (m: number) => monthLabel(m).replace(/ 20(\d\d)$/, " '$1");

  const countBy = (values: string[]) => {
    const map = new Map<string, number>();
    for (const v of values) map.set(v || '(kosong)', (map.get(v || '(kosong)') ?? 0) + 1);
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  };
  const segmentCounts = new Map(countBy(cs.map((c) => c.segment)));
  const channels = countBy(cs.map((c) => c.firstChannel));
  const repeatersBy = new Map(countBy(cs.filter((c) => c.orders > 1).map((c) => c.firstChannel)));
  // Sama dengan halaman /kota: penulisan kota yang hanya beda huruf besar/kecil digabung.
  const cities = cityStats(view)
    .slice(0, 10)
    .map((s) => [s.kota, s.customers] as const);
  const csCounts = countBy(cs.filter((c) => c.orders > 1).map((c) => c.lastCs)).filter(([k]) => k !== '-').slice(0, 10);

  const maskedShare = ds.totals.valid ? ds.totals.masked / ds.totals.valid : 0;

  // Ringkasan periode (filter dari-sampai, default bulan ini): order, omzet, customer beli, baru vs repeat order.
  const range = readRange(sp, thisMonth(today));
  const firstDate = new Map(cs.map((c) => [c.phone, c.firstDate]));
  const periodOrders = view.orders.filter((o) => inRange(o.date, range));
  const periodBuyers = new Set(periodOrders.map((o) => o.phone));
  const periodNew = [...periodBuyers].filter((p) => inRange(firstDate.get(p) ?? '', range)).length;
  const periodOmzet = periodOrders.reduce((sum, o) => sum + o.total, 0);
  const periodCrm = periodOrders.filter((o) => o.channel === CHANNEL_CRM);

  return (
    <>
      <RangeFilter path="/" sp={sp} range={range} today={today} allFrom={START_DATE} note="berlaku untuk baris Periode">
        <Form action="" className="filter-bar">
          <input type="hidden" name="dari" value={range.dari} />
          <input type="hidden" name="sampai" value={range.sampai} />
          <ProductSelect value={produk} />
        </Form>
      </RangeFilter>

      <h2 className="section-title">
        Periode {formatDate(range.dari)} - {formatDate(range.sampai)}
      </h2>
      <div className="stats-grid">
        <Kpi label="Omzet Periode" value={formatCompactRupiah(periodOmzet)} hint={`${formatNumber(periodOrders.length)} order · CRM ${formatCompactRupiah(periodCrm.reduce((a, o) => a + o.total, 0))}`} icon={Wallet} tone="amber" />
        <Kpi label="Customer Beli" value={formatNumber(periodBuyers.size)} hint={`no. HP unik yang order di periode ini`} icon={Users} />
        <Kpi label="Customer Baru" value={formatNumber(periodNew)} hint={`${formatPercent(periodBuyers.size ? periodNew / periodBuyers.size : 0)} dari customer beli`} icon={UserCheck} tone="purple" />
        <Kpi
          label="Customer Repeat Order"
          value={formatNumber(periodBuyers.size - periodNew)}
          hint={`${formatNumber(new Set(periodCrm.map((o) => o.phone)).size)} customer lewat CRM`}
          icon={Repeat}
          tone="emerald"
        />
      </div>

      <h2 className="section-title">Semua data (2023 - sekarang)</h2>

      <div className="stats-grid">
        <Kpi label="Total Customer" value={formatNumber(cs.length)} hint={`No. HP unik yang pernah beli ${productLabel}`} icon={Users} />
        <Kpi
          label="Customer RO"
          value={formatNumber(repeaters)}
          hint={`${formatPercent(cs.length ? repeaters / cs.length : 0)} customer beli lebih dari 1x`}
          icon={Repeat}
          tone="emerald"
        />
        <Kpi
          label="Customer Aktif"
          value={formatNumber(active)}
          hint={`${formatPercent(cs.length ? active / cs.length : 0)} beli dalam 60 hari terakhir`}
          icon={UserCheck}
          tone="purple"
        />
        <Kpi label="Omzet Customer" value={formatCompactRupiah(omzet)} hint={`Rata-rata ${formatCompactRupiah(cs.length ? omzet / cs.length : 0)} / customer`} icon={Wallet} tone="amber" />
      </div>

      <Card
        title="Jadwal Promo Bulan Ini"
        description="Promo yang sedang / akan berjalan, dari menu Jadwal Promo CRM."
        actions={<Link className="link" href="/jadwal-promo">Lihat kalender →</Link>}
      >
        <UpcomingPromos records={promos} today={today} />
      </Card>

      <Card title="Customer per Bulan" description="Jumlah customer unik yang order tiap bulan: customer baru vs customer repeat order.">
        <StackedBars
          data={months.map(([m, v]) => ({ label: shortLabel(m), values: { fresh: v.fresh, ro: v.ro } }))}
          series={[
            { key: 'fresh', label: 'Customer baru', color: 'var(--info)' },
            { key: 'ro', label: 'Customer RO', color: 'var(--success)' },
          ]}
        />
      </Card>

      <div className="grid-2">
        <Card
          title="Segmen RFM"
          description="Sebaran customer berdasarkan Recency, Frequency, Monetary."
          actions={<Link className="link" href={`/rfm?produk=${produk}`}>Lihat analisa →</Link>}
        >
          <HBars
            items={SEGMENTS.map((s) => ({
              label: <Link href={`/customers?produk=${produk}&segmen=${s.id}`}>{s.label}</Link>,
              value: segmentCounts.get(s.id) ?? 0,
              color: s.color,
              sub: `(${formatPercent(cs.length ? (segmentCounts.get(s.id) ?? 0) / cs.length : 0)})`,
            }))}
          />
        </Card>
        <Card title="Omzet per Bulan" description="Total nilai order customer teridentifikasi.">
          <StackedBars
            data={months.map(([m, v]) => ({ label: shortLabel(m), values: { omzet: v.omzet } }))}
            series={[{ key: 'omzet', label: 'Omzet', color: 'var(--primary)' }]}
            format={formatCompactRupiah}
          />
        </Card>
      </div>

      <div className="grid-3">
        <Card title="Channel Akuisisi" description="Dari mana customer pertama kali beli, dan berapa persen yang lanjut repeat order.">
          <SplitBars
            items={channels.map(([label, value]) => ({
              label,
              value,
              color: label === CHANNEL_CRM ? 'var(--success)' : 'var(--primary)',
              sub: `${formatPercent((repeatersBy.get(label) ?? 0) / value)} lanjut RO · ${formatNumber(repeatersBy.get(label) ?? 0)} customer`,
            }))}
          />
        </Card>
        <Card
          title="Top 10 Kota"
          description="Jumlah customer per kota."
          actions={
            <Link className="link" href={`/kota?produk=${produk}`}>
              Semua kota →
            </Link>
          }
        >
          <HBars items={cities.map(([label, value]) => ({ label, value }))} color="var(--purple)" />
        </Card>
        <Card title="Top 10 CS (Customer RO)" description="Customer RO berdasarkan CS order terakhir.">
          <HBars items={csCounts.map(([label, value]) => ({ label, value }))} color="var(--success)" />
        </Card>
      </div>

      <div className="note">
        <ShieldAlert size={16} />
        <span>
          {formatNumber(ds.totals.marketplace)} order marketplace (Shopee, TikTok, Lazada, Tokopedia) dan data MP / TikTok yang di-follow up CS (adv CRM:MP, ro MP) tidak dimasukkan ke data CRM.{' '}
          {formatNumber(ds.totals.masked)} order ({formatPercent(maskedShare)}) tanpa no. HP yang valid tidak bisa dihitung sebagai
          customer. {formatNumber(ds.totals.cancelled)} order
          batal, {formatNumber(ds.totals.retur)} order retur / gagal kirim (data tracking), dan {formatNumber(ds.totals.nonCustomer)}{' '}
          order non-customer (endorse / giveaway: CS Afia, Bagas, Dhani, FF) tidak dihitung, termasuk sebagai customer baru.{' '}
          <Link className="link" href="/retur">
            Lihat customer retur →
          </Link>
        </span>
      </div>
    </>
  );
}
