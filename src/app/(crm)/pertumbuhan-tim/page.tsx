import { Suspense } from 'react';
import { connection } from 'next/server';
import Form from 'next/form';
import { Download, Package, Target, TrendingUp, Users } from 'lucide-react';
import { getDataset } from '@/lib/dataset';
import { todayWib } from '@/lib/laporanOtomatis';
import { param, SearchParams } from '@/lib/params';
import { growthOf, growthReport } from '@/lib/pertumbuhanOtomatis';
import { AutoSubmitSelect } from '@/components/ShellControls';
import { TargetButton } from '@/components/TargetForms';
import { Card, Kpi, LoadingBlock, PageHeader } from '@/components/ui';
import { formatNumber, formatPercent } from '@/utils/formatters';

export default function PertumbuhanTimPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <>
      <PageHeader
        title="Pertumbuhan Tim CRM"
        description="Capaian alamat & box tiap CS CRM per bulan otomatis dari data order (tanpa input). Yang diisi hanya target bulanan; % capaian dan % pertumbuhan dihitung otomatis."
      />
      <Suspense fallback={<LoadingBlock label="Menghitung pertumbuhan tim..." />}>
        <Pertumbuhan searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const MONTHS_LONG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

function Growth({ v }: { v: number | null }) {
  if (v === null) return <span className="muted-small">-</span>;
  const tone = v >= 0.05 ? 'success' : v <= -0.05 ? 'danger' : 'warning';
  return <span className={`pill tone-${tone}`}>{`${v > 0 ? '+' : ''}${formatPercent(v, 1)}`}</span>;
}

async function Pertumbuhan({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await connection(); // dihitung per request: memakai tanggal hari ini
  const sp = await searchParams;
  const today = todayWib();
  const thisYear = +today.slice(0, 4);
  const tahunParam = Number(param(sp, 'tahun'));
  const tahun = Number.isInteger(tahunParam) && tahunParam >= 2023 && tahunParam <= thisYear ? tahunParam : thisYear;
  const r = await growthReport(await getDataset(), tahun);
  const bulanParam = Number(param(sp, 'bulan'));
  const bulan = Number.isInteger(bulanParam) && bulanParam >= 1 && bulanParam <= Math.max(r.lastMonth, 1) ? bulanParam : Math.max(r.lastMonth, 1);
  const m = bulan - 1;
  // Bulan berjalan belum lengkap: pertumbuhan dibanding bulan penuh sebelumnya menyesatkan, jadi tidak ditampilkan.
  const running = (i: number) => tahun === thisYear && i === r.lastMonth - 1;
  const rows = r.rows.filter((row) => row.months[m].qty || row.months[m].targetBox || row.months[m].targetAlamat);
  const team = rows.reduce(
    (t, row) => ({ box: t.box + row.months[m].qty, alamat: t.alamat + row.months[m].closing, target: t.target + (row.months[m].targetBox ?? 0) }),
    { box: 0, alamat: 0, target: 0 },
  );
  const prevBox = r.rows.reduce((s, row) => s + (m === 0 ? (r.prevDecember.get(row.cs.toUpperCase()) ?? 0) : row.months[m - 1].qty), 0);
  const maxBox = Math.max(1, ...r.rows.flatMap((row) => row.months.map((c) => c.qty)));
  const years = Array.from({ length: thisYear - 2023 + 1 }, (_, i) => thisYear - i);

  return (
    <>
      <Form action="" className="filter-bar">
        <label className="field">
          <span>Tahun</span>
          <AutoSubmitSelect name="tahun" defaultValue={String(tahun)}>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </AutoSubmitSelect>
        </label>
        <label className="field">
          <span>Bulan detail</span>
          <AutoSubmitSelect name="bulan" defaultValue={String(bulan)}>
            {MONTHS_LONG.slice(0, Math.max(r.lastMonth, 1)).map((name, i) => (
              <option key={name} value={i + 1}>
                {name}
              </option>
            ))}
          </AutoSubmitSelect>
        </label>
        <a className="btn-ghost filter-action" href={`/api/export/pertumbuhan-tim?tahun=${tahun}`}>
          <Download size={15} /> Export Excel
        </a>
      </Form>

      <div className="stats-grid">
        <Kpi label={`Capaian Box ${MONTHS_LONG[m]}`} value={formatNumber(team.box)} hint={`${formatNumber(team.alamat)} alamat · tim CRM`} icon={Package} />
        <Kpi
          label="Pertumbuhan"
          value={prevBox && !running(m) ? `${team.box >= prevBox ? '+' : ''}${formatPercent(team.box / prevBox - 1, 1)}` : '-'}
          hint={running(m) ? `${MONTHS_LONG[m]} masih berjalan` : `Box dibanding ${MONTHS_LONG[(m + 11) % 12]} (${formatNumber(prevBox)})`}
          icon={TrendingUp}
          tone="emerald"
        />
        <Kpi
          label="% Capaian Target"
          value={team.target ? formatPercent(team.box / team.target, 1) : '-'}
          hint={team.target ? `Target box ${formatNumber(team.target)}` : 'Target bulan ini belum diisi'}
          icon={Target}
          tone="amber"
        />
        <Kpi label="CS CRM" value={formatNumber(rows.length)} hint={`Aktif di ${MONTHS_LONG[m]} ${tahun}`} icon={Users} tone="purple" />
      </div>

      <Card
        title={`Detail ${MONTHS_LONG[m]} ${tahun}`}
        description="Capaian otomatis dari order CRM per CS. % capaian = capaian box ÷ target box, % pertumbuhan = box dibanding bulan sebelumnya."
      >
        <div className="table-wrapper">
          <table className="data-table compact crm-result">
            <thead>
              <tr>
                <th>CS</th>
                <th className="num">Target alamat</th>
                <th className="num">Target box</th>
                <th className="num">Capaian alamat</th>
                <th className="num">Capaian box</th>
                <th>% Capaian</th>
                <th className="num">% Pertumbuhan</th>
                <th className="num">RO 1</th>
                <th className="num">RO 2+</th>
                <th className="num">Up selling</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const c = row.months[m];
                const pct = c.targetBox ? c.qty / c.targetBox : null;
                return (
                  <tr key={row.cs}>
                    <td>
                      <strong>{row.cs}</strong>
                    </td>
                    <td className="num">{c.targetAlamat === null ? <span className="muted-small">-</span> : formatNumber(c.targetAlamat)}</td>
                    <td className="num">{c.targetBox === null ? <span className="muted-small">-</span> : formatNumber(c.targetBox)}</td>
                    <td className="num">{formatNumber(c.closing)}</td>
                    <td className="num">
                      <strong>{formatNumber(c.qty)}</strong>
                    </td>
                    <td>
                      {pct === null ? (
                        <span className="muted-small" title="Target belum diisi">-</span>
                      ) : (
                        <div className="cr-cell">
                          <div className={`cr-track${pct >= 1 ? ' done' : ''}`}>
                            <div style={{ width: `${Math.min(100, pct * 100)}%` }} />
                          </div>
                          <strong>{formatPercent(pct, 0)}</strong>
                        </div>
                      )}
                    </td>
                    <td className="num">
                      {running(m) ? <span className="muted-small">berjalan</span> : <Growth v={growthOf(r, row, m)} />}
                    </td>
                    <td className="num">{formatNumber(c.ro1)}</td>
                    <td className="num">{formatNumber(c.ro2)}</td>
                    <td className="num">{c.closing ? formatNumber(c.qty / c.closing, 2) : '-'}</td>
                    <td className="nowrap">
                      <TargetButton
                        compact
                        tahun={tahun}
                        bulan={bulan}
                        bulanLabel={MONTHS_LONG[m]}
                        cs={row.cs.toUpperCase()}
                        targetAlamat={c.targetAlamat}
                        targetBox={c.targetBox}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <section className="table-card">
        <div className="table-toolbar">
          <span>
            <strong>Capaian box per bulan {tahun}</strong> · angka kecil = pertumbuhan dibanding bulan sebelumnya · klik bulan untuk melihat detail
          </span>
        </div>
        <div className="table-wrapper">
          <table className="data-table compact heat-table growth-table">
            <thead>
              <tr>
                <th className="sticky-col">CS</th>
                {MONTHS.slice(0, Math.max(r.lastMonth, 1)).map((name, i) => (
                  <th key={name} className={`num${i === m ? ' today' : ''}`}>
                    <a className="link" href={`?tahun=${tahun}&bulan=${i + 1}`}>
                      {name}
                    </a>
                    {running(i) && <small>berjalan</small>}
                  </th>
                ))}
                <th className="num">Total</th>
              </tr>
            </thead>
            <tbody>
              {r.rows
                .filter((row) => row.total.qty)
                .map((row) => (
                  <tr key={row.cs}>
                    <td className="sticky-col nowrap">
                      <strong>{row.cs}</strong>
                    </td>
                    {row.months.slice(0, Math.max(r.lastMonth, 1)).map((c, i) => {
                      const g = running(i) ? null : growthOf(r, row, i);
                      return (
                        <td
                          key={i}
                          className="num"
                          style={c.qty ? { background: `color-mix(in srgb, var(--primary) ${8 + Math.round((c.qty / maxBox) * 45)}%, transparent)` } : undefined}
                          title={`${row.cs} · ${MONTHS_LONG[i]}\n${c.closing} alamat · ${c.qty} box${c.targetBox ? ` · target ${c.targetBox}` : ''}`}
                        >
                          {c.qty ? formatNumber(c.qty) : ''}
                          {c.qty > 0 && g !== null && <small className={g >= 0 ? 'up' : 'down'}>{`${g >= 0 ? '▲' : '▼'}${Math.abs(Math.round(g * 100))}%`}</small>}
                        </td>
                      );
                    })}
                    <td className="num">
                      <strong>{formatNumber(row.total.qty)}</strong>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
