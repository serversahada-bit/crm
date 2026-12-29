import { Suspense } from 'react';
import Link from 'next/link';
import { getDataset } from '@/lib/dataset';
import { capaianPct, growthReport, MonthCell, TEAM_TARGET_CS } from '@/lib/pertumbuhanOtomatis';
import { TeamTargetButton } from '@/components/TargetForms';
import { CalendarDays, CheckCheck, ClipboardList, Hourglass, PenLine, Target } from 'lucide-react';
import { PageTabs } from '@/components/PageTabs';
import Form from 'next/form';
import { AutoSubmitInput } from '@/components/ShellControls';
import { requireAdmin } from '@/lib/auth';
import { param, SearchParams } from '@/lib/params';
import { listMonth } from '@/lib/matriks';
import { Card, Kpi, LoadingBlock, PageHeader } from '@/components/ui';
import { MatriksManager } from '@/components/MatriksForms';
import { formatNumber, formatPercent } from '@/utils/formatters';

export const MATRIKS_TABS = [
  { href: '/matriks', label: 'Isi Matriks', icon: PenLine },
  { href: '/matriks/target', label: 'Target & Capaian', icon: Target },
] as const;

/** Halaman Matriks KPI; `view` = sub menu (tabel isian matriks, atau target & capaian tim). */
export function MatriksPage({ searchParams, view }: { searchParams: Promise<SearchParams>; view: 'input' | 'rekap' }) {
  return (
    <>
      <PageHeader
        title="Matriks KPI"
        description="Matriks KPI bulanan tim CS CRM: poin penilaian, norm (target), result, argument, dan koreksi. Bisa import dari file spreadsheet HC."
      />
      <Suspense fallback={<LoadingBlock label="Memuat matriks..." />}>
        <Matriks searchParams={searchParams} view={view} />
      </Suspense>
    </>
  );
}

async function Matriks({ searchParams, view }: { searchParams: Promise<SearchParams>; view: 'input' | 'rekap' }) {
  await requireAdmin(); // CS dialihkan ke dashboard; juga menandai halaman dihitung per request (bulan berjalan)
  const sp = await searchParams;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
  const bulanParam = param(sp, 'bulan');
  const month = /^\d{4}-\d{2}$/.test(bulanParam) ? bulanParam : today.slice(0, 7);

  const records = await listMonth(month);
  const withResult = records.filter((r) => r.result).length;

  return (
    <>
      <PageTabs tabs={MATRIKS_TABS} active={view === 'rekap' ? '/matriks/target' : '/matriks'} query={`bulan=${month}`}>
        {view === 'rekap' && (
          <Form action="/matriks/target" className="subnav-month">
            <label className="field">
              <span>Bulan</span>
              <AutoSubmitInput type="month" name="bulan" defaultValue={month} key={month} required />
            </label>
          </Form>
        )}
      </PageTabs>
      {view === 'rekap' ? (
        <>
      <div className="stats-grid">
        <Kpi label="Poin Matriks" value={formatNumber(records.length)} hint="CS CRM bulan ini" icon={ClipboardList} />
        <Kpi label="Sudah Ada Result" value={formatNumber(withResult)} icon={CheckCheck} tone="emerald" />
        <Kpi label="Belum Diisi" value={formatNumber(records.length - withResult)} hint="result masih kosong" icon={Hourglass} tone="amber" />
        <Kpi label="Bulan" value={new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`))} icon={CalendarDays} tone="purple" />
      </div>
      <Suspense fallback={<LoadingBlock label="Memuat target tim..." />}>
        <TargetTim month={month} />
      </Suspense>
        </>
      ) : (
        <MatriksManager key={month} month={month} records={records} />
      )}
    </>
  );
}

const MONTHS_LONG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const num = (n: number | null) => (n === null ? <span className="muted-small">-</span> : formatNumber(n));

function Pct({ c }: { c: MonthCell }) {
  const pct = capaianPct(c);
  if (pct === null) return <span className="muted-small">-</span>;
  return <span className={`pill tone-${pct >= 1 ? 'success' : pct >= 0.7 ? 'warning' : 'danger'}`}>{formatPercent(pct, 0)}</span>;
}

/** Target tim CRM & tiap CRM untuk bulan matriks (sama dengan menu Pertumbuhan Tim), capaian otomatis dari order CRM. */
async function TargetTim({ month }: { month: string }) {
  const tahun = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7)) - 1;
  const r = await growthReport(await getDataset(), tahun);
  const team = r.team[m];
  const prevTeamBox = m === 0 ? r.prevDecemberTeam : r.team[m - 1].qty;
  // Sama dengan Pertumbuhan Tim: anggota aktif + CS yang punya order / target di bulan ini.
  const rows = r.rows.filter((row) => row.aktif || row.months[m].qty > 0 || row.months[m].targetBox !== null || row.months[m].targetAlamat !== null);
  const members = [
    { cs: TEAM_TARGET_CS, label: 'Target tim (keseluruhan)', targetAlamat: r.teamTargets[m].targetAlamat, targetBox: r.teamTargets[m].targetBox, lastBox: prevTeamBox },
    ...rows.map((row) => ({
      cs: row.cs,
      targetAlamat: row.months[m].targetAlamat,
      targetBox: row.months[m].targetBox,
      lastBox: m === 0 ? (r.prevDecember.get(row.key) ?? 0) : row.months[m - 1].qty,
    })),
  ];
  return (
    <Card
      title={`Target Tim CRM · ${MONTHS_LONG[m]} ${tahun}`}
      description="Target tim dan target tiap CRM (sama dengan menu Pertumbuhan Tim). Capaian alamat & box otomatis dari order CRM. Target tim kosong = jumlah target per CRM."
      actions={
        <div className="toolbar-actions">
          <Link className="btn-ghost" href={`/pertumbuhan-tim?tahun=${tahun}&bulan=${m + 1}`}>
            Detail di Pertumbuhan Tim
          </Link>
          <TeamTargetButton tahun={tahun} bulan={m + 1} bulanLabel={MONTHS_LONG[m]} prevLabel={MONTHS_LONG[(m + 11) % 12].slice(0, 3)} members={members} />
        </div>
      }
    >
      <div className="table-wrapper">
        <table className="data-table compact crm-result">
          <thead>
            <tr>
              <th>CRM</th>
              <th className="num">Target alamat</th>
              <th className="num">Target box</th>
              <th className="num">Capaian alamat</th>
              <th className="num">Capaian box</th>
              <th className="num">% Capaian</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const c = row.months[m];
              return (
                <tr key={row.cs}>
                  <td>
                    <strong>{row.cs}</strong>
                  </td>
                  <td className="num">{num(c.targetAlamat)}</td>
                  <td className="num">{num(c.targetBox)}</td>
                  <td className="num">{formatNumber(c.closing)}</td>
                  <td className="num">{formatNumber(c.qty)}</td>
                  <td className="num">
                    <Pct c={c} />
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <th>Tim CRM{r.teamTargets[m].targetBox !== null || r.teamTargets[m].targetAlamat !== null ? ' (target tim)' : ''}</th>
              <td className="num">{num(team.targetAlamat)}</td>
              <td className="num">{num(team.targetBox)}</td>
              <td className="num">{formatNumber(team.closing)}</td>
              <td className="num">{formatNumber(team.qty)}</td>
              <td className="num">
                <Pct c={team} />
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </Card>
  );
}
