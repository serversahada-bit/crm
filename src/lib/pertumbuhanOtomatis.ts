// Pertumbuhan tim CRM otomatis: capaian per CS per bulan dari order CRM; target bulanan diisi manual
// (crm_pertumbuhan_tim). Yang dihitung hanya CS Tim CRM (lihat crmRoster), termasuk yang sekarang sudah
// nonaktif / keluar; order CRM yang diinput CS akuisisi (mis. Kiky, Intan) tidak ikut. Variasi nama digabung (csKey).
import type { RowDataPacket } from 'mysql2';
import { Capaian, capaianPerCs, csKey, emptyCapaian } from './capaian';
import type { Dataset } from './dataset';
import { pool, sourcePool } from './db';
import { todayWib } from './laporanOtomatis';
import { listTeam } from './pembagian';
import { listYear } from './pertumbuhan';
import type { XlsxSheet } from './xlsx';

export interface MonthCell extends Capaian {
  targetAlamat: number | null;
  targetBox: number | null;
  /** Baris tim: box anggota yang punya target box saja, supaya % capaian tidak terdongkrak CS yang belum diberi target. */
  boxForTarget?: number;
}

/** % capaian box terhadap target box; null bila target belum diisi. */
export const capaianPct = (c: MonthCell) => (c.targetBox ? (c.boxForTarget ?? c.qty) / c.targetBox : null);

/** Nama CS untuk target tim keseluruhan di crm_pertumbuhan_tim (bila kosong, target tim = jumlah target per CRM). */
export const TEAM_TARGET_CS = 'TIM CRM';

export interface GrowthRow {
  cs: string; // nama di Tim CRM, mis. "Sherly" (CS lama: variasi nama dengan box terbanyak)
  key: string; // csKey(cs)
  aktif: boolean; // anggota aktif Tim CRM di menu Pembagian CRM saat ini
  crm: boolean; // dihitung sebagai CS Tim CRM (false: hanya punya target, capaian tidak dihitung)
  months: MonthCell[]; // index 0 = Januari
  total: Capaian;
}

/** Capaian bulan berjalan s.d. tanggal data terakhir vs bulan lalu s.d. tanggal yang sama (untuk briefing harian). */
export interface MtdCell {
  cur: Capaian; // tgl 1 s.d. `until`
  prev: Capaian; // tgl 1 bulan lalu s.d. tanggal yang sama
  last: Capaian; // hari `until` saja (capaian terakhir)
}

export interface Mtd {
  month: number; // 0-based
  until: string; // tanggal data terakhir (YYYY-MM-DD)
  prevUntil: string; // tanggal yang sama di bulan lalu
  daysLeft: number; // sisa hari di bulan ini setelah `until`
  perKey: Map<string, MtdCell>;
  team: MtdCell;
}

export interface GrowthReport {
  tahun: number;
  lastMonth: number; // bulan terakhir yang sudah berjalan (1-12)
  rows: GrowthRow[];
  team: MonthCell[]; // jumlah seluruh CS Tim CRM per bulan; target = target tim bila diisi, selain itu jumlah target per CRM
  teamTargets: { targetAlamat: number | null; targetBox: number | null }[]; // target tim yang diisi langsung, per bulan
  teamTotal: Capaian;
  prevDecember: Map<string, number>; // box Desember tahun sebelumnya per csKey, untuk pertumbuhan Januari
  prevDecemberTeam: number;
  mtd: Mtd | null; // hanya untuk bulan berjalan
}

const CAPAIAN_KEYS = Object.keys(emptyCapaian()) as (keyof Capaian)[];

/** Tambahkan kolom capaian saja (MonthCell juga berisi target, yang dijumlah terpisah). */
function addCapaian(into: Capaian, c: Capaian) {
  for (const k of CAPAIAN_KEYS) into[k] += c[k];
}

const addTarget = (a: number | null, b: number | null) => (b === null ? a : (a ?? 0) + b);

/**
 * Kunci CS yang dihitung CS Tim CRM:
 * - pernah tercatat jenis_cs = 'CRM' di data_crm_cs (impor sheet Progres, mis. "CS Laily (CRM)") pada rentang from..to;
 *   CS 'AKUISISI' (Kiky, Intan, Ratna, ...) tidak dihitung walau sesekali menginput order ber-adv CRM;
 * - anggota menu Pembagian CRM (aktif / nonaktif) dan akun CRM (login_crm posisi CRM, jabatan ... CRM).
 * Tidak per bulan: impor progres bisa tidak lengkap (mis. Laily tidak tercatat Oktober padahal masih pegang CRM).
 */
async function crmRoster(from: string, to: string): Promise<Set<string>> {
  const roster = new Set<string>();
  const [progres, users, team] = await Promise.all([
    sourcePool
      .query<RowDataPacket[]>(`SELECT DISTINCT cs FROM data_crm_cs WHERE jenis_cs = 'CRM' AND tanggal BETWEEN ? AND ?`, [from, to])
      .then(([r]) => r.map((x) => String(x.cs ?? '')))
      .catch(() => [] as string[]), // tabel impor progres belum ada: pakai anggota tim & akun saja
    pool
      .query<RowDataPacket[]>(`SELECT nama_cs FROM login_crm WHERE nama_cs IS NOT NULL AND posisi = 'CRM' AND jabatan LIKE '%CRM%'`)
      .then(([r]) => r.map((x) => String(x.nama_cs ?? '')))
      .catch(() => [] as string[]),
    listTeam().then((t) => t.map((m) => m.nama)),
  ]);
  for (const name of [...progres, ...users, ...team]) if (csKey(name)) roster.add(csKey(name));
  return roster;
}

export async function growthReport(ds: Dataset, tahun: number): Promise<GrowthReport> {
  const today = todayWib();
  const lastMonth = tahun < +today.slice(0, 4) ? 12 : tahun > +today.slice(0, 4) ? 0 : +today.slice(5, 7);
  const crmOnly = (o: { channel: string }) => o.channel.startsWith('CRM');
  const [targets, team, roster] = await Promise.all([listYear(tahun), listTeam(), crmRoster(`${tahun - 1}-01-01`, `${tahun}-12-31`)]);
  const isCrm = (key: string) => roster.has(key);
  const perCs = capaianPerCs(ds, `${tahun}-01-01`, `${tahun}-12-31`, (o) => o.date.slice(5, 7), crmOnly).filter((r) => r.tim === 'CRM');
  const prev = capaianPerCs(ds, `${tahun - 1}-12-01`, `${tahun - 1}-12-31`, () => '12', crmOnly);

  // CS Tim CRM yang pegang order CRM di tahun ini (termasuk yang sudah keluar / nonaktif), anggota Tim CRM
  // (walau belum ada order), dan CS yang diberi target.
  const names = new Map<string, { cs: string; qty: number; fixed: boolean }>();
  const addName = (cs: string, qty: number, fixed: boolean) => {
    const key = csKey(cs);
    if (!key) return;
    const cur = names.get(key);
    if (!cur || (!cur.fixed && (fixed || qty > cur.qty))) names.set(key, { cs, qty, fixed });
  };
  for (const m of team) addName(m.nama, 0, true); // nama dari menu Pembagian CRM diutamakan
  for (const r of perCs) if (r.total.qty > 0 && isCrm(csKey(r.cs))) addName(r.cs, r.total.qty, false);
  for (const t of targets) if (t.cs.toUpperCase() !== TEAM_TARGET_CS) addName(t.cs, 0, false);
  const active = new Set(team.filter((m) => m.aktif).map((m) => csKey(m.nama)));
  const members = [...names].map(([key, { cs }]) => ({ cs, key, aktif: active.has(key) }));
  const keys = new Set(members.map((m) => m.key));

  const rows: GrowthRow[] = members.map(({ cs, key, aktif }) => {
    const parts = perCs.filter((r) => csKey(r.cs) === key);
    const total = emptyCapaian();
    const crm = isCrm(key);
    const months = Array.from({ length: 12 }, (_, i) => {
      const c = emptyCapaian();
      if (crm) {
        for (const p of parts) {
          const m = p.byKey.get(String(i + 1).padStart(2, '0'));
          if (m) addCapaian(c, m);
        }
      }
      addCapaian(total, c);
      const t = targets.filter((x) => x.cs.toUpperCase() !== TEAM_TARGET_CS && csKey(x.cs) === key && x.bulan === i + 1);
      return {
        ...c,
        targetAlamat: t.reduce<number | null>((s, x) => addTarget(s, x.targetAlamat), null),
        targetBox: t.reduce<number | null>((s, x) => addTarget(s, x.targetBox), null),
      };
    });
    return { cs, key, aktif, crm, months, total };
  });
  rows.sort((a, b) => b.total.qty - a.total.qty);

  const teamTargets = Array.from({ length: 12 }, (_, i) => {
    const t = targets.find((x) => x.cs.toUpperCase() === TEAM_TARGET_CS && x.bulan === i + 1);
    return { targetAlamat: t?.targetAlamat ?? null, targetBox: t?.targetBox ?? null };
  });
  const teamMonths = Array.from({ length: 12 }, (_, i) => {
    const c: MonthCell = { ...emptyCapaian(), targetAlamat: null, targetBox: null, boxForTarget: 0 };
    for (const row of rows) {
      addCapaian(c, row.months[i]);
      if (row.months[i].targetBox !== null) c.boxForTarget! += row.months[i].qty;
      c.targetAlamat = addTarget(c.targetAlamat, row.months[i].targetAlamat);
      c.targetBox = addTarget(c.targetBox, row.months[i].targetBox);
    }
    // Target tim yang diisi langsung menggantikan jumlah target per CRM, dan dibandingkan dengan capaian seluruh tim.
    if (teamTargets[i].targetAlamat !== null) c.targetAlamat = teamTargets[i].targetAlamat;
    if (teamTargets[i].targetBox !== null) {
      c.targetBox = teamTargets[i].targetBox;
      c.boxForTarget = c.qty;
    }
    return c;
  });
  const teamTotal = emptyCapaian();
  for (const row of rows) addCapaian(teamTotal, row.total);

  const prevDecember = new Map<string, number>();
  for (const r of prev) {
    const key = csKey(r.cs);
    if (keys.has(key) && isCrm(key)) prevDecember.set(key, (prevDecember.get(key) ?? 0) + r.total.qty);
  }
  const mtdKeys = new Set([...keys].filter(isCrm));
  return {
    tahun,
    lastMonth,
    rows,
    mtd: tahun === +today.slice(0, 4) ? monthToDate(ds, today, mtdKeys, crmOnly) : null,
    team: teamMonths,
    teamTargets,
    teamTotal,
    prevDecember,
    prevDecemberTeam: [...prevDecember.values()].reduce((s, v) => s + v, 0),
  };
}

function iso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/**
 * Capaian bulan berjalan s.d. tanggal data terakhir (ds.refDate, atau hari ini) dibanding bulan lalu s.d. tanggal yang
 * sama (tanggal disesuaikan bila bulan lalu lebih pendek), per CS (csKey) dan total tim.
 */
function monthToDate(ds: Dataset, today: string, keys: Set<string>, crmOnly: (o: { channel: string }) => boolean): Mtd | null {
  const until = ds.refDate && ds.refDate.slice(0, 7) === today.slice(0, 7) ? ds.refDate : today;
  const [y, mo, d] = until.split('-').map(Number);
  const from = `${until.slice(0, 7)}-01`;
  const prevFrom = iso(new Date(Date.UTC(y, mo - 2, 1)));
  const prevLast = new Date(Date.UTC(y, mo - 1, 0)).getUTCDate();
  const prevUntil = iso(new Date(Date.UTC(y, mo - 2, Math.min(d, prevLast))));
  const monthLast = new Date(Date.UTC(y, mo, 0)).getUTCDate();

  const sum = (rows: ReturnType<typeof capaianPerCs>) => {
    const map = new Map<string, Capaian>();
    for (const r of rows) {
      const key = csKey(r.cs);
      if (r.tim !== 'CRM' || !keys.has(key)) continue;
      const c = map.get(key) ?? emptyCapaian();
      addCapaian(c, r.total);
      map.set(key, c);
    }
    return map;
  };
  const cur = sum(capaianPerCs(ds, from, until, () => 'x', crmOnly));
  const prev = sum(capaianPerCs(ds, prevFrom, prevUntil, () => 'x', crmOnly));
  const last = sum(capaianPerCs(ds, until, until, () => 'x', crmOnly));
  const perKey = new Map<string, MtdCell>();
  const team: MtdCell = { cur: emptyCapaian(), prev: emptyCapaian(), last: emptyCapaian() };
  for (const key of keys) {
    const cell = { cur: cur.get(key) ?? emptyCapaian(), prev: prev.get(key) ?? emptyCapaian(), last: last.get(key) ?? emptyCapaian() };
    perKey.set(key, cell);
    addCapaian(team.cur, cell.cur);
    addCapaian(team.prev, cell.prev);
    addCapaian(team.last, cell.last);
  }
  return { month: mo - 1, until, prevUntil, daysLeft: monthLast - d, perKey, team };
}

/** % pertumbuhan box s.d. tanggal yang sama (bulan berjalan); null bila bulan lalu 0. */
export const mtdGrowth = (c: MtdCell | undefined) => (c && c.prev.qty > 0 ? c.cur.qty / c.prev.qty - 1 : null);

/** % pertumbuhan box bulan `m` (0-based) dibanding bulan sebelumnya; null bila bulan sebelumnya 0. */
export function growthOf(r: GrowthReport, row: GrowthRow, m: number): number | null {
  const before = m === 0 ? (r.prevDecember.get(row.key) ?? 0) : row.months[m - 1].qty;
  return before > 0 ? row.months[m].qty / before - 1 : null;
}

/** % pertumbuhan box seluruh tim bulan `m` (0-based) dibanding bulan sebelumnya. */
export function teamGrowthOf(r: GrowthReport, m: number): number | null {
  const before = m === 0 ? r.prevDecemberTeam : r.team[m - 1].qty;
  return before > 0 ? r.team[m].qty / before - 1 : null;
}

const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

export function growthSheet(r: GrowthReport): XlsxSheet {
  const pct = (v: number | null) => (v === null ? null : Math.round(v * 10000) / 100);
  const rows: (string | number | null)[][] = [];
  for (const row of r.rows) {
    for (let m = 0; m < Math.max(r.lastMonth, 1); m++) {
      const c = row.months[m];
      if (!c.qty && !c.targetBox && !c.targetAlamat) continue;
      rows.push([
        r.tahun,
        MONTHS[m],
        row.cs,
        c.targetAlamat,
        c.targetBox,
        c.closing,
        c.qty,
        pct(c.targetBox ? c.qty / c.targetBox : null),
        pct(growthOf(r, row, m)),
        c.ro1,
        c.ro2,
        c.closing ? Math.round((c.qty / c.closing) * 100) / 100 : null,
      ]);
    }
  }
  return {
    name: `Pertumbuhan Tim ${r.tahun}`,
    columns: [
      { header: 'Tahun', width: 7 },
      { header: 'Bulan', width: 11 },
      { header: 'CS', width: 14 },
      { header: 'Target Alamat', width: 11, money: true },
      { header: 'Target Box', width: 10, money: true },
      { header: 'Capaian Alamat', width: 12, money: true },
      { header: 'Capaian Box', width: 11, money: true },
      { header: '% Capaian', width: 10 },
      { header: '% Pertumbuhan', width: 12 },
      { header: 'Closing RO 1', width: 10, money: true },
      { header: 'Closing RO 2+', width: 10, money: true },
      { header: 'Up Selling', width: 10 },
    ],
    rows,
  };
}

/** Progres tim CRM per bulan (jumlah seluruh anggota). */
export function teamProgressSheet(r: GrowthReport): XlsxSheet {
  const pct = (v: number | null) => (v === null ? null : Math.round(v * 10000) / 100);
  return {
    name: `Progres Tim ${r.tahun}`,
    columns: [
      { header: 'Bulan', width: 11 },
      { header: 'Target Alamat', width: 11, money: true },
      { header: 'Target Box', width: 10, money: true },
      { header: 'Capaian Alamat', width: 12, money: true },
      { header: 'Capaian Box', width: 11, money: true },
      { header: '% Capaian', width: 10 },
      { header: '% Pertumbuhan', width: 12 },
      { header: 'Closing RO 1', width: 10, money: true },
      { header: 'Closing RO 2+', width: 10, money: true },
      { header: 'Up Selling', width: 10 },
      { header: 'Omset', width: 14, money: true },
    ],
    rows: r.team.slice(0, Math.max(r.lastMonth, 1)).map((c, m) => [
      MONTHS[m],
      c.targetAlamat,
      c.targetBox,
      c.closing,
      c.qty,
      pct(capaianPct(c)),
      pct(teamGrowthOf(r, m)),
      c.ro1,
      c.ro2,
      c.closing ? Math.round((c.qty / c.closing) * 100) / 100 : null,
      c.omset,
    ]),
  };
}

/** Laporan untuk satu CS (bukan admin): hanya baris dia, dan angka "tim" = angka dia sendiri. */
export function scopeGrowth(r: GrowthReport, key: string): GrowthReport {
  const rows = r.rows.filter((row) => row.key === key);
  const own = rows[0];
  const emptyMonth = (): MonthCell => ({ ...emptyCapaian(), targetAlamat: null, targetBox: null, boxForTarget: 0 });
  const team = Array.from({ length: 12 }, (_, i) => (own ? { ...own.months[i], boxForTarget: own.months[i].qty } : emptyMonth()));
  const mtdTeam = r.mtd?.perKey.get(key);
  return {
    ...r,
    rows,
    team,
    teamTargets: r.teamTargets.map(() => ({ targetAlamat: null, targetBox: null })),
    teamTotal: own ? own.total : emptyCapaian(),
    prevDecemberTeam: r.prevDecember.get(key) ?? 0,
    mtd: r.mtd ? { ...r.mtd, team: mtdTeam ?? { cur: emptyCapaian(), prev: emptyCapaian(), last: emptyCapaian() } } : null,
  };
}
