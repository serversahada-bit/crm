import { Suspense } from 'react';
import { CheckCheck, ClipboardList, Hourglass, ListChecks } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { findCheck, listChecks, listTasks, periodEnd, Periode, PERIODES, periodStart, tasksFor } from '@/lib/checklist';
import { listTeam } from '@/lib/pembagian';
import { listUsers } from '@/lib/users';
import { ChecklistBoard, PersonSheet } from '@/components/ChecklistForms';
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
        description="Lembar kerja tiap CS (tugas rutin harian, pekanan, dan bulanan tinggal dicentang), ditambah catatan aktivitas lain: statusnya, jam kerja, link hasil pekerjaan, dan feedback."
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

/** Keterangan periode yang memuat `tanggal`, mis. "8 Des 2026 - 14 Des 2026" untuk pekanan. */
function periodLabels(tanggal: string): Record<Periode, string> {
  const range = (p: Periode) => `${formatDate(periodStart(tanggal, p))} - ${formatDate(periodEnd(tanggal, p))}`;
  return Object.fromEntries(
    PERIODES.map((p) => [
      p.value,
      p.value === 'harian'
        ? formatDate(tanggal)
        : p.value === 'bulanan'
          ? new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${tanggal}T00:00:00Z`))
          : range(p.value),
    ]),
  ) as Record<Periode, string>;
}

async function Aktivitas({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const me = await requireUser(); // juga menandai halaman dihitung per request (tanggal hari ini)
  const sp = await searchParams;
  const param_ = param(sp, 'tanggal');
  const tanggal = DATE_RE.test(param_) && !Number.isNaN(Date.parse(param_)) ? param_ : todayWib();

  const [records, people, tasks, checks, team, users] = await Promise.all([
    listRange(tanggal, tanggal),
    listPeople(),
    listTasks(),
    listChecks(tanggal),
    listTeam(),
    listUsers(),
  ]);

  // Lembar kerja: semua orang yang dikenal (tim CRM, nama CS di akun login, pengisi daily activity, tugas khusus).
  const myName = (me.namaCs ?? '').toUpperCase();
  const names = [
    ...new Set(
      [
        ...team.filter((m) => m.aktif).map((m) => m.nama),
        ...users.filter((u) => u.aktif && u.namaCs).map((u) => u.namaCs!),
        ...people.map((p) => p.nama),
        ...tasks.flatMap((t) => t.untuk),
      ].map((n) => n.toUpperCase()),
    ),
  ].sort();
  const sheets: PersonSheet[] = names
    .map((nama) => ({
      nama,
      tasks: tasksFor(tasks, nama).map((t) => {
        const check = findCheck(checks, t, nama, tanggal);
        return { id: t.id, tugas: t.tugas, periode: t.periode, khusus: t.untuk.length > 0, at: check?.at ?? null, by: check?.by ?? '' };
      }),
    }))
    .filter((s) => s.tasks.length > 0);
  const sheetDone = sheets.reduce((n, s) => n + s.tasks.filter((t) => t.at).length, 0);
  const sheetTotal = sheets.reduce((n, s) => n + s.tasks.length, 0);
  const done = records.filter((r) => r.status === 'Done').length;
  const daily = records.filter((r) => r.status === 'Daily').length;
  const pending = records.filter((r) => r.status === 'In-progress' || r.status === 'Follow up' || r.status === 'Hold').length;

  return (
    <>
      <div className="stats-grid">
        <Kpi
          label="Lembar Kerja"
          value={sheetTotal ? `${formatNumber(sheetDone)} / ${formatNumber(sheetTotal)}` : '-'}
          hint={sheetTotal ? `tugas rutin dicentang · ${formatDate(tanggal)}` : 'belum ada tugas rutin'}
          icon={ListChecks}
        />
        <Kpi label="Aktivitas Lain" value={formatNumber(records.length)} hint={`dicatat ${formatDate(tanggal)}`} icon={ClipboardList} tone="purple" />
        <Kpi label="Done" value={formatNumber(done)} hint={`${formatNumber(daily)} aktivitas Daily`} icon={CheckCheck} tone="emerald" />
        <Kpi label="Belum Selesai" value={formatNumber(pending)} hint="In-progress, Follow up & Hold" icon={Hourglass} tone="amber" />
      </div>
      <ChecklistBoard
        key={`lembar-${tanggal}`}
        tanggal={tanggal}
        sheets={sheets}
        initial={sheets.some((s) => s.nama === myName) ? myName : (sheets[0]?.nama ?? '')}
        isAdmin={me.role === 'admin'}
        myName={myName}
        tasks={tasks}
        names={names}
        crmNames={team.filter((m) => m.aktif).map((m) => m.nama.toUpperCase())}
        periodLabels={periodLabels(tanggal)}
      />
      <AktivitasManager key={`aktivitas-${tanggal}`} tanggal={tanggal} prevDay={shiftDay(tanggal, -1)} nextDay={shiftDay(tanggal, 1)} records={records} people={people} />
    </>
  );
}
