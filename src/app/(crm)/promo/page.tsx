import { Suspense } from 'react';
import { Gift, TicketPercent, Truck, Wallet } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { param, SearchParams } from '@/lib/params';
import { listMonth } from '@/lib/promo';
import { sumValues } from '@/lib/promoForm';
import { Kpi, LoadingBlock, PageHeader } from '@/components/ui';
import { PromoManager } from '@/components/PromoForms';
import { formatPercent, formatRupiah } from '@/utils/formatters';

export default function PromoPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <>
      <PageHeader
        title="Omset & Promo Harian"
        description="Input harian omset dan biaya promo (voucher ongkir, ongkir, free produk, hadiah, cashback) per produk. Total dan persentase dihitung otomatis."
      />
      <Suspense fallback={<LoadingBlock label="Memuat data promo..." />}>
        <Promo searchParams={searchParams} />
      </Suspense>
    </>
  );
}

/** Tanggal hari ini di WIB, "YYYY-MM-DD". */
function todayWib(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
}

function daysOfMonth(month: string): string[] {
  const [y, m] = month.split('-').map(Number);
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
}

async function Promo({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireUser(); // juga menandai halaman dihitung per request (tanggal hari ini)
  const sp = await searchParams;
  const today = todayWib();
  const bulanParam = param(sp, 'bulan');
  const month = /^\d{4}-\d{2}$/.test(bulanParam) ? bulanParam : today.slice(0, 7);

  const records = await listMonth(month);
  const filled = new Set(records.map((r) => r.tanggal));
  // Tambah Data: hari ini bila belum diisi, selain itu tanggal pertama yang masih kosong.
  const defaultTanggal =
    today.startsWith(month) && !filled.has(today) ? today : (daysOfMonth(month).find((d) => d <= today && !filled.has(d)) ?? `${month}-01`);

  const total = sumValues(records.map((r) => r.values));
  const gifts = total.free_produk + total.hadiah + total.cashback;
  const pct = (n: number) => (total.omset ? `${formatPercent(n / total.omset, 2)} dari omset` : undefined);
  const monthLabel = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01`));

  return (
    <>
      <div className="stats-grid">
        <Kpi label="Omset" value={formatRupiah(total.omset)} hint={`${filled.size} hari terisi di ${monthLabel}`} icon={Wallet} />
        <Kpi label="Voucher Ongkir" value={formatRupiah(total.voucher_ongkir)} hint={pct(total.voucher_ongkir)} icon={TicketPercent} tone="amber" />
        <Kpi label="Ongkir" value={formatRupiah(total.ongkir)} hint={pct(total.ongkir)} icon={Truck} tone="purple" />
        <Kpi label="Free Produk + Hadiah + Cashback" value={formatRupiah(gifts)} hint={pct(gifts)} icon={Gift} tone="emerald" />
      </div>
      <PromoManager month={month} records={records} defaultTanggal={defaultTanggal} />
    </>
  );
}
