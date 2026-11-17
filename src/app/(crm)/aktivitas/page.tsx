import { Suspense } from 'react';
import { CheckCheck, ClipboardList, Hourglass, Users } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { param, SearchParams } from '@/lib/params';
import { listPeople, listRange } from '@/lib/aktivitas';
import { DATE_RE } from '@/lib/promoForm';
import { Kpi, LoadingBlock, PageHeader } from '@/components/ui';
import { AktivitasManager } from '@/components/AktivitasForms';
import { formatDate, formatNumber } from '@/utils/formatters';

export default function AktivitasPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <>
      <PageHeader
        title="Daily Activity"
        description="Aktivitas harian tim CS/CRM: apa yang dikerjakan, statusnya, jam kerja, link hasil pekerjaan, dan feedback."
      />
      <Suspense fallback={<LoadingBlock label="Memuat daily activity..." />}>
        <Aktivitas searchParams={searchParams} />
      </Suspense>
    </>
  );
}

/** Tanggal hari ini di WIB, "YYYY-MM-DD". */
function todayWib(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
}

function shiftDay(tanggal: string, days: number): string {
  const d = new Date(`${tanggal}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

async function Aktivitas({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireUser(); // juga menandai halaman dihitung per request (tanggal hari ini)
  const sp = await searchParams;
  const param_ = param(sp, 'tanggal');
  const tanggal = DATE_RE.test(param_) && !Number.isNaN(Date.parse(param_)) ? param_ : todayWib();

  const [records, people] = await Promise.all([listRange(tanggal, tanggal), listPeople()]);
  const filled = new Set(records.map((r) => r.nama));
  const done = records.filter((r) => r.status === 'Done').length;
  const daily = records.filter((r) => r.status === 'Daily').length;
  const pending = records.filter((r) => r.status === 'In-progress' || r.status === 'Follow up' || r.status === 'Hold').length;
  const expected = new Set([...filled, ...people.map((p) => p.nama)]).size;

  return (
    <>
      <div className="stats-grid">
        <Kpi label="Aktivitas" value={formatNumber(records.length)} hint={formatDate(tanggal)} icon={ClipboardList} />
        <Kpi label="Done" value={formatNumber(done)} hint={`${formatNumber(daily)} aktivitas Daily`} icon={CheckCheck} tone="emerald" />
        <Kpi label="Belum Selesai" value={formatNumber(pending)} hint="In-progress, Follow up & Hold" icon={Hourglass} tone="amber" />
        <Kpi label="Sudah Mengisi" value={`${formatNumber(filled.size)} / ${formatNumber(expected)}`} hint="orang aktif 30 hari terakhir" icon={Users} tone="purple" />
      </div>
      <AktivitasManager key={tanggal} tanggal={tanggal} prevDay={shiftDay(tanggal, -1)} nextDay={shiftDay(tanggal, 1)} records={records} people={people} />
    </>
  );
}
