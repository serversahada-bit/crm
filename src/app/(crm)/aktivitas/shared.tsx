import { Suspense } from 'react';
import Form from 'next/form';
import Link from 'next/link';
import { BarChart3, CheckCheck, ChevronLeft, ChevronRight, ClipboardList, Hourglass, ListChecks, PenLine } from 'lucide-react';
import { AutoSubmitInput } from '@/components/ShellControls';
import { PageTabs } from '@/components/PageTabs';
import { RangeFilter } from '@/components/RangeFilter';
import { rangeQuery, readRange, thisMonth } from '@/lib/range';
import { requireUser } from '@/lib/auth';
import { findCheck, listChecks, listTasks, periodEnd, Periode, PERIODES, periodStart, tasksFor } from '@/lib/checklist';
import { listTeam } from '@/lib/pembagian';
import { listUsers } from '@/lib/users';
import { ChecklistBoard, PersonSheet } from '@/components/ChecklistForms';
import { param, SearchParams } from '@/lib/params';
import { listPeople, listRange } from '@/lib/aktivitas';
import { getScope, ownRows } from '@/lib/scope';
import { DATE_RE } from '@/lib/promoForm';
import { Kpi, LoadingBlock, PageHeader } from '@/components/ui';
import { AktivitasManager } from '@/components/AktivitasForms';
import { formatDate, formatNumber } from '@/utils/formatters';
import { isAdminRole } from '@/lib/roles';

export type AktivitasView = 'lembar' | 'input' | 'rekap';

export const AKTIVITAS_TABS = [
  { href: '/aktivitas', label: 'Lembar Kerja', icon: ListChecks },
  { href: '/aktivitas/isi', label: 'Isi Aktivitas', icon: PenLine },
  { href: '/aktivitas/rekap', label: 'Rekap', icon: BarChart3 },
] as const;

const ACTIVE: Record<AktivitasView, string> = { lembar: '/aktivitas', input: '/aktivitas/isi', rekap: '/aktivitas/rekap' };

/** Halaman Daily Activity; `view` = sub menu (lembar kerja, tabel isian aktivitas, atau rekap). */
export function AktivitasPage({ searchParams, view }: { searchParams: Promise<SearchParams>; view: AktivitasView }) {
  return (
    <>
      <PageHeader
        title="Daily Activity"
        description="Lembar kerja tiap CS (tugas rutin harian, pekanan, dan bulanan tinggal dicentang), ditambah catatan aktivitas lain: statusnya, jam kerja, link hasil pekerjaan, dan feedback."
      />
      <Suspense fallback={<LoadingBlock label="Memuat daily activity..." />}>
        <Aktivitas searchParams={searchParams} view={view} />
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

async function Aktivitas({ searchParams, view }: { searchParams: Promise<SearchParams>; view: AktivitasView }) {
  const me = await requireUser(); // juga menandai halaman dihitung per request (tanggal hari ini)
  const sp = await searchParams;
  const param_ = param(sp, 'tanggal');
  const tanggal = DATE_RE.test(param_) && !Number.isNaN(Date.parse(param_)) ? param_ : todayWib();
  const nameParam = param(sp, 'nama').toUpperCase();

  // Rekap memakai rentang dari-sampai (default hari ini); Lembar Kerja & Isi Aktivitas per hari.
  const range = view === 'rekap' ? readRange(sp, { dari: tanggal, sampai: tanggal }) : { dari: tanggal, sampai: tanggal };
  const exportRange = view === 'rekap' ? range : thisMonth(tanggal);
  const [allRecords, allPeople, tasks, checks, team, users, scope] = await Promise.all([
    listRange(range.dari, range.sampai),
    listPeople(),
    listTasks(),
    listChecks(tanggal),
    listTeam(),
    listUsers(),
    getScope(),
  ]);
  // CS hanya melihat aktivitas & lembar kerjanya sendiri.
  const records = ownRows(allRecords, scope, (r) => r.nama);
  const people = ownRows(allPeople, scope, (p) => p.nama);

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
  ]
    .filter((n) => scope.all || n === myName)
    .sort();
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
      <PageTabs tabs={AKTIVITAS_TABS} active={ACTIVE[view]} query={view === 'rekap' ? `tanggal=${range.sampai}` : `tanggal=${tanggal}`}>
        {view === 'lembar' && (
          <Form action="/aktivitas" className="subnav-month">
            <label className="field">
              <span>Tanggal</span>
              <div className="day-nav">
                <Link className="icon-link" href={`?tanggal=${shiftDay(tanggal, -1)}`} title="Hari sebelumnya" aria-label="Hari sebelumnya">
                  <ChevronLeft size={16} />
                </Link>
                <AutoSubmitInput type="date" name="tanggal" defaultValue={tanggal} key={tanggal} required />
                <Link className="icon-link" href={`?tanggal=${shiftDay(tanggal, 1)}`} title="Hari berikutnya" aria-label="Hari berikutnya">
                  <ChevronRight size={16} />
                </Link>
              </div>
            </label>
          </Form>
        )}
      </PageTabs>
      {view === 'rekap' && <RangeFilter path="/aktivitas/rekap" sp={sp} range={range} today={todayWib()} drop={['tanggal']} />}
      {view === 'rekap' && (
      <div className="stats-grid">
        <Kpi
          label="Lembar Kerja"
          value={sheetTotal ? `${formatNumber(sheetDone)} / ${formatNumber(sheetTotal)}` : '-'}
          hint={sheetTotal ? `tugas rutin dicentang · ${formatDate(tanggal)}` : 'belum ada tugas rutin'}
          icon={ListChecks}
        />
        <Kpi label="Aktivitas Lain" value={formatNumber(records.length)} hint={`dicatat ${range.dari === range.sampai ? formatDate(range.dari) : `${formatDate(range.dari)} - ${formatDate(range.sampai)}`}`} icon={ClipboardList} tone="purple" />
        <Kpi label="Done" value={formatNumber(done)} hint={`${formatNumber(daily)} aktivitas Daily`} icon={CheckCheck} tone="emerald" />
        <Kpi label="Belum Selesai" value={formatNumber(pending)} hint="In-progress, Follow up & Hold" icon={Hourglass} tone="amber" />
      </div>
      )}
      {view === 'lembar' && (
      <ChecklistBoard
        key={`lembar-${tanggal}`}
        tanggal={tanggal}
        sheets={sheets}
        isAdmin={isAdminRole(me.role)}
        myName={myName}
        tasks={tasks}
        names={names}
        crmNames={team.filter((m) => m.aktif).map((m) => m.nama.toUpperCase())}
        periodLabels={periodLabels(tanggal)}
      />
      )}
      {view !== 'lembar' && (
      <AktivitasManager key={`aktivitas-${tanggal}-${rangeQuery(range)}`} view={view} exportQuery={rangeQuery(exportRange)} rangeLabel={view === 'rekap' && range.dari !== range.sampai ? `${formatDate(range.dari)} - ${formatDate(range.sampai)}` : undefined} initialNama={view === 'input' && nameParam ? nameParam : 'all'} tanggal={tanggal} prevDay={shiftDay(tanggal, -1)} nextDay={shiftDay(tanggal, 1)} records={records} people={people} names={names} myName={myName} />
      )}
    </>
  );
}
