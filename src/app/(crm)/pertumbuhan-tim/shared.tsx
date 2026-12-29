import { Suspense } from 'react';
import { getScope } from '@/lib/scope';
import { connection } from 'next/server';
import Form from 'next/form';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Download, Megaphone, Package, Target, TrendingUp, Users } from 'lucide-react';
import { getDataset } from '@/lib/dataset';
import { todayWib } from '@/lib/laporanOtomatis';
import { param, SearchParams } from '@/lib/params';
import { capaianPct, growthOf, growthReport, scopeGrowth, MonthCell, mtdGrowth, TEAM_TARGET_CS, teamGrowthOf } from '@/lib/pertumbuhanOtomatis';
import { AutoSubmitSelect } from '@/components/ShellControls';
import { TeamTargetSheet } from '@/components/TargetForms';
import { PageTabs } from '@/components/PageTabs';
import { Card, Kpi, LoadingBlock, PageHeader } from '@/components/ui';
import { formatCompactRupiah, formatDate, formatNumber, formatPercent, formatRupiah } from '@/utils/formatters';

export const PERTUMBUHAN_TABS = [
  { href: '/pertumbuhan-tim', label: 'Laporan', icon: TrendingUp },
  { href: '/pertumbuhan-tim/target', label: 'Isi Target', icon: Target },
] as const;

/** Halaman Pertumbuhan Tim CRM; `view` = sub menu (laporan, atau tabel isian target bulanan). */
export function PertumbuhanTimPage({ searchParams, view }: { searchParams: Promise<SearchParams>; view: 'input' | 'rekap' }) {
  return (
    <>
      <PageHeader
        title="Pertumbuhan Tim CRM"
        description="Progres & pertumbuhan Tim CRM per bulan selama setahun, otomatis dari seluruh order CRM (semua CS yang pegang order CRM di bulan itu, termasuk yang sekarang nonaktif). Yang diisi hanya target bulanan di sub menu Isi Target; % capaian dan % pertumbuhan dihitung otomatis."
      />
      <Suspense fallback={<LoadingBlock label="Menghitung pertumbuhan tim..." />}>
        <Pertumbuhan searchParams={searchParams} view={view} />
      </Suspense>
    </>
  );
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const MONTHS_LONG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

const dash = (n: number | null, fmt = formatNumber) => (n ? fmt(n) : <span className="muted-small">-</span>);
const upSell = (c: { qty: number; closing: number }) => (c.closing ? formatNumber(c.qty / c.closing, 2) : '-');

function Growth({ v }: { v: number | null }) {
  if (v === null) return <span className="muted-small">-</span>;
  const tone = v >= 0.05 ? 'success' : v <= -0.05 ? 'danger' : 'warning';
  return <span className={`pill tone-${tone}`}>{`${v > 0 ? '+' : ''}${formatPercent(v, 1)}`}</span>;
}

/** % capaian box terhadap target box, dengan bar. */
function Capaian({ c }: { c: MonthCell }) {
  const pct = capaianPct(c);
  if (pct === null) return <span className="muted-small" title="Target belum diisi">-</span>;
  return (
    <div className="cr-cell">
      <div className={`cr-track${pct >= 1 ? ' done' : ''}`}>
        <div style={{ width: `${Math.min(100, pct * 100)}%` }} />
      </div>
      <strong>{formatPercent(pct, 0)}</strong>
    </div>
  );
}

async function Pertumbuhan({ searchParams, view }: { searchParams: Promise<SearchParams>; view: 'input' | 'rekap' }) {
  await connection(); // dihitung per request: memakai tanggal hari ini
  const sp = await searchParams;
  const today = todayWib();
  const thisYear = +today.slice(0, 4);
  const tahunParam = Number(param(sp, 'tahun'));
  const tahun = Number.isInteger(tahunParam) && tahunParam >= 2023 && tahunParam <= thisYear ? tahunParam : thisYear;
  const growthAll = await growthReport(await getDataset(), tahun);
  const scope = await getScope();
  if (view === 'input' && !scope.all) redirect('/pertumbuhan-tim'); // isi target khusus admin
  const r = scope.all ? growthAll : scopeGrowth(growthAll, scope.key); // CS: hanya baris dia
  const shown = Math.max(r.lastMonth, 1);
  const bulanParam = Number(param(sp, 'bulan'));
  const bulan = Number.isInteger(bulanParam) && bulanParam >= 1 && bulanParam <= shown ? bulanParam : shown;
  const m = bulan - 1;
  // Bulan berjalan belum lengkap: pertumbuhan dibanding bulan penuh sebelumnya menyesatkan, jadi tidak ditampilkan.
  const running = (i: number) => tahun === thisYear && i === r.lastMonth - 1;
  const team = r.team[m];
  // Bulan berjalan: pertumbuhan dibanding bulan lalu s.d. tanggal yang sama (briefing harian).
  const mtd = r.mtd;
  const sameDay = (i: number) => (running(i) && mtd ? `s.d. tgl ${Number(mtd.until.slice(8))}` : '');
  const teamGrowth = (i: number) => (running(i) ? mtdGrowth(mtd?.team) : teamGrowthOf(r, i));
  const rowGrowth = (row: (typeof r.rows)[number], i: number) => (running(i) ? mtdGrowth(mtd?.perKey.get(row.key)) : growthOf(r, row, i));
  const prevBox = m === 0 ? r.prevDecemberTeam : r.team[m - 1].qty;
  const maxBox = Math.max(1, ...r.rows.flatMap((row) => row.months.map((c) => c.qty)));
  const years = Array.from({ length: thisYear - 2023 + 1 }, (_, i) => thisYear - i);
  const prevLabel = MONTHS[(m + 11) % 12];
  // CS yang tampil di bulan i: anggota aktif, atau punya order / target di bulan itu (CS lama tetap ikut di bulannya).
  const inMonth = (row: (typeof r.rows)[number], i: number) =>
    row.aktif || row.months[i].qty > 0 || row.months[i].targetBox !== null || row.months[i].targetAlamat !== null;
  const monthRows = r.rows.filter((row) => inMonth(row, m));
  const sellers = monthRows.filter((row) => row.months[m].qty > 0);
  const yearRows = r.rows.filter((row) => row.aktif || row.total.qty > 0);
  const Nonaktif = ({ row }: { row: (typeof r.rows)[number] }) =>
    row.aktif ? null : (
      <span className="muted-small" title="Tidak aktif di menu Pembagian CRM saat ini; capaiannya tetap dihitung di bulan dia pegang order">
        {' '}
        · nonaktif
      </span>
    );
  const members = [
    {
      cs: TEAM_TARGET_CS,
      label: 'Target tim (keseluruhan)',
      targetAlamat: r.teamTargets[m].targetAlamat,
      targetBox: r.teamTargets[m].targetBox,
      lastBox: prevBox,
    },
    ...monthRows.map((row) => ({
    cs: row.cs,
    targetAlamat: row.months[m].targetAlamat,
    targetBox: row.months[m].targetBox,
    lastBox: m === 0 ? (r.prevDecember.get(row.key) ?? 0) : row.months[m - 1].qty,
    })),
  ];

  return (
    <>
      {scope.all && <PageTabs tabs={PERTUMBUHAN_TABS} active={view === 'input' ? '/pertumbuhan-tim/target' : '/pertumbuhan-tim'} query={`tahun=${tahun}&bulan=${bulan}`} />}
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
          <span>Bulan detail & target</span>
          <AutoSubmitSelect name="bulan" defaultValue={String(bulan)}>
            {MONTHS_LONG.slice(0, shown).map((name, i) => (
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

      <div className="target-bar">
        <span>
          <Target size={16} /> <strong>Target {MONTHS_LONG[m]} {tahun}</strong>
          {' · '}
          {team.targetBox || team.targetAlamat
            ? `box ${team.targetBox === null ? '-' : formatNumber(team.targetBox)}, alamat ${team.targetAlamat === null ? '-' : formatNumber(team.targetAlamat)}${r.teamTargets[m].targetBox !== null ? ' (target tim)' : ''} · target per CRM ${members.slice(1).filter((x) => x.targetBox !== null || x.targetAlamat !== null).length} dari ${members.length - 1} terisi`
            : view === 'input'
              ? 'belum diisi. Ketik target alamat & box tiap CS di tabel di bawah; capaiannya dihitung otomatis.'
              : 'belum diisi.'}
        </span>
        {view !== 'input' && scope.all && (
          <Link className="btn-ghost" href={`/pertumbuhan-tim/target?tahun=${tahun}&bulan=${bulan}`}>
            <Target size={15} /> Isi target
          </Link>
        )}
      </div>
      {view === 'input' ? (
        <TeamTargetSheet tahun={tahun} bulan={bulan} bulanLabel={MONTHS_LONG[m]} prevLabel={prevLabel} members={members} />
      ) : (
        <>

      <div className="stats-grid">
        <Kpi label={`Capaian Box ${MONTHS_LONG[m]}`} value={formatNumber(team.qty)} hint={`${formatNumber(team.closing)} alamat · up sell ${upSell(team)}`} icon={Package} />
        <Kpi
          label="Pertumbuhan"
          value={teamGrowth(m) === null ? '-' : `${teamGrowth(m)! >= 0 ? '+' : ''}${formatPercent(teamGrowth(m)!, 1)}`}
          hint={
            running(m) && mtd
              ? `s.d. ${formatDate(mtd.until)} vs s.d. ${formatDate(mtd.prevUntil)} (${formatNumber(mtd.team.prev.qty)} box)`
              : `Box dibanding ${MONTHS_LONG[(m + 11) % 12]} (${formatNumber(prevBox)})`
          }
          icon={TrendingUp}
          tone="emerald"
        />
        <Kpi
          label="% Capaian Target"
          value={team.targetBox ? formatPercent(capaianPct(team) ?? 0, 1) : '-'}
          hint={
            team.targetBox
              ? `${formatNumber(team.boxForTarget ?? team.qty)} dari target box ${formatNumber(team.targetBox)} (CS yang punya target)`
              : `Target ${MONTHS_LONG[m]} belum diisi (tombol Isi target)`
          }
          icon={Target}
          tone="amber"
        />
        <Kpi
          label={`CS CRM ${MONTHS_LONG[m]}`}
          value={formatNumber(sellers.length)}
          hint={sellers.map((row) => row.cs).join(', ') || 'Belum ada order CRM'}
          icon={Users}
          tone="purple"
        />
      </div>

      {mtd && running(m) && (
        <Card
          title={`Briefing Harian · s.d. ${formatDate(mtd.until)}`}
          description={`Capaian ${MONTHS_LONG[m]} s.d. ${formatDate(mtd.until)} dibanding ${MONTHS_LONG[(m + 11) % 12]} s.d. ${formatDate(mtd.prevUntil)} (tanggal yang sama). Kekurangan = target box − capaian, dibagi sisa ${mtd.daysLeft} hari di bulan ini.`}
        >
          <div className="table-wrapper">
            <table className="data-table compact crm-result">
              <thead>
                <tr>
                  <th>CS</th>
                  <th className="num">Box tgl {Number(mtd.until.slice(8))}</th>
                  <th className="num">Box s.d. {formatDate(mtd.until).replace(/ \d{4}$/, '')}</th>
                  <th className="num">Box s.d. {formatDate(mtd.prevUntil).replace(/ \d{4}$/, '')}</th>
                  <th className="num">Pertumbuhan</th>
                  <th className="num">Target box</th>
                  <th className="num">Kekurangan</th>
                  <th className="num">Perlu / hari</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ...r.rows
                    .filter((row) => mtd.perKey.has(row.key))
                    .map((row) => ({ name: row.cs, row, cell: mtd.perKey.get(row.key)!, target: row.months[m].targetBox, total: false }))
                    .filter((x) => x.row.aktif || x.cell.cur.qty > 0 || x.cell.prev.qty > 0 || x.target !== null),
                  { name: 'Total tim', cell: mtd.team, target: team.targetBox, total: true },
                ].map(({ name, cell, target, total }) => {
                  const short = target === null ? null : Math.max(0, target - cell.cur.qty);
                  const Cell = total ? 'th' : 'td';
                  return (
                    <tr key={name} className={total ? 'row-total' : undefined}>
                      <Cell>{total ? name : <strong>{name}</strong>}</Cell>
                      <td className="num">{formatNumber(cell.last.qty)}</td>
                      <td className="num">
                        <strong>{formatNumber(cell.cur.qty)}</strong>
                        <div className="muted-small">{formatNumber(cell.cur.closing)} alamat</div>
                      </td>
                      <td className="num">{formatNumber(cell.prev.qty)}</td>
                      <td className="num">
                        <Growth v={mtdGrowth(cell)} />
                      </td>
                      <td className="num">{dash(target)}</td>
                      <td className="num">
                        {short === null ? (
                          <span className="muted-small" title="Target belum diisi">-</span>
                        ) : short === 0 ? (
                          <span className="pill tone-success">Tercapai</span>
                        ) : (
                          <strong>{formatNumber(short)}</strong>
                        )}
                      </td>
                      <td className="num">{short && mtd.daysLeft > 0 ? formatNumber(Math.ceil(short / mtd.daysLeft)) : <span className="muted-small">-</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="muted-small">
            <Megaphone size={12} /> Untuk briefing pagi: capaian terakhir tim, kekurangan box, dan pertumbuhan dibanding bulan lalu di tanggal yang sama.
          </p>
        </Card>
      )}

      <Card
        title={`Progres Tim CRM ${tahun}`}
        description="Jumlah seluruh order CRM per bulan (semua CS yang pegang order CRM di bulan itu, termasuk yang sekarang sudah nonaktif). % capaian = box ÷ target box, % pertumbuhan = box dibanding bulan sebelumnya, up sell = box ÷ alamat. Klik bulan untuk melihat detail per CS."
      >
        <div className="table-wrapper">
          <table className="data-table compact crm-result">
            <thead>
              <tr>
                <th>Bulan</th>
                <th className="num">Target alamat</th>
                <th className="num">Target box</th>
                <th className="num">Capaian alamat</th>
                <th className="num">Capaian box</th>
                <th>% Capaian</th>
                <th className="num">% Pertumbuhan</th>
                <th className="num">RO 1</th>
                <th className="num">RO 2+</th>
                <th className="num">Up sell</th>
                <th className="num">Omset</th>
              </tr>
            </thead>
            <tbody>
              {r.team.slice(0, shown).map((c, i) => (
                <tr key={i} className={i === m ? 'row-selected' : undefined}>
                  <td className="nowrap">
                    <a className="link strong" href={`?tahun=${tahun}&bulan=${i + 1}`}>
                      {MONTHS_LONG[i]}
                    </a>
                    {running(i) && <span className="muted-small"> · berjalan</span>}
                  </td>
                  <td className="num">{dash(c.targetAlamat)}</td>
                  <td className="num">{dash(c.targetBox)}</td>
                  <td className="num">{formatNumber(c.closing)}</td>
                  <td className="num">
                    <strong>{formatNumber(c.qty)}</strong>
                  </td>
                  <td>
                    <Capaian c={c} />
                  </td>
                  <td className="num">
                    <Growth v={teamGrowth(i)} />
                    {sameDay(i) && <div className="muted-small">{sameDay(i)}</div>}
                  </td>
                  <td className="num">{formatNumber(c.ro1)}</td>
                  <td className="num">{formatNumber(c.ro2)}</td>
                  <td className="num">{upSell(c)}</td>
                  <td className="num nowrap">{formatRupiah(c.omset)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th>Total {tahun}</th>
                <td className="num">{dash(r.team.reduce<number>((s, c) => s + (c.targetAlamat ?? 0), 0))}</td>
                <td className="num">{dash(r.team.reduce<number>((s, c) => s + (c.targetBox ?? 0), 0))}</td>
                <td className="num">{formatNumber(r.teamTotal.closing)}</td>
                <td className="num">{formatNumber(r.teamTotal.qty)}</td>
                <td />
                <td />
                <td className="num">{formatNumber(r.teamTotal.ro1)}</td>
                <td className="num">{formatNumber(r.teamTotal.ro2)}</td>
                <td className="num">{upSell(r.teamTotal)}</td>
                <td className="num nowrap">{formatCompactRupiah(r.teamTotal.omset)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>

      <Card
        title={`Detail per CS · ${MONTHS_LONG[m]} ${tahun}`}
        description="Capaian otomatis dari order CRM per CS (variasi nama digabung, mis. Sherly + Sherly FR). Tampil: anggota aktif Tim CRM dan CS yang punya order / target di bulan ini. Target diisi lewat tombol Isi target di atas."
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
                <th className="num">Up sell</th>
              </tr>
            </thead>
            <tbody>
              {monthRows.map((row) => {
                const c = row.months[m];
                return (
                  <tr key={row.cs}>
                    <td>
                      <strong>{row.cs}</strong>
                      <Nonaktif row={row} />
                    </td>
                    <td className="num">{dash(c.targetAlamat)}</td>
                    <td className="num">{dash(c.targetBox)}</td>
                    <td className="num">{formatNumber(c.closing)}</td>
                    <td className="num">
                      <strong>{formatNumber(c.qty)}</strong>
                    </td>
                    <td>
                      <Capaian c={c} />
                    </td>
                    <td className="num">
                      <Growth v={rowGrowth(row, m)} />
                    </td>
                    <td className="num">{formatNumber(c.ro1)}</td>
                    <td className="num">{formatNumber(c.ro2)}</td>
                    <td className="num">{upSell(c)}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <th>Total tim</th>
                <td className="num">{dash(team.targetAlamat)}</td>
                <td className="num">{dash(team.targetBox)}</td>
                <td className="num">{formatNumber(team.closing)}</td>
                <td className="num">{formatNumber(team.qty)}</td>
                <td>
                  <Capaian c={team} />
                </td>
                <td className="num">
                  <Growth v={teamGrowth(m)} />
                  {sameDay(m) && <div className="muted-small">{sameDay(m)}</div>}
                </td>
                <td className="num">{formatNumber(team.ro1)}</td>
                <td className="num">{formatNumber(team.ro2)}</td>
                <td className="num">{upSell(team)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>

      <section className="table-card">
        <div className="table-toolbar">
          <span>
            <strong>Capaian box per CS per bulan {tahun}</strong> · angka kecil = pertumbuhan dibanding bulan sebelumnya (bulan berjalan: s.d. tanggal yang sama) · klik bulan untuk melihat detail
          </span>
        </div>
        <div className="table-wrapper">
          <table className="data-table compact heat-table growth-table">
            <thead>
              <tr>
                <th className="sticky-col">CS</th>
                {MONTHS.slice(0, shown).map((name, i) => (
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
              {yearRows.map((row) => (
                <tr key={row.cs}>
                  <td className="sticky-col nowrap">
                    <strong>{row.cs}</strong>
                    <Nonaktif row={row} />
                  </td>
                  {row.months.slice(0, shown).map((c, i) => {
                    const g = rowGrowth(row, i);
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
      )}
    </>
  );
}
