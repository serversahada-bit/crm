// Pertumbuhan tim CRM otomatis: capaian per CS per bulan dari order CRM; target bulanan diisi manual (crm_pertumbuhan_tim).
import { Capaian, capaianPerCs, emptyCapaian } from './capaian';
import type { Dataset } from './dataset';
import { todayWib } from './laporanOtomatis';
import { listYear } from './pertumbuhan';
import type { XlsxSheet } from './xlsx';

export interface MonthCell extends Capaian {
  targetAlamat: number | null;
  targetBox: number | null;
}

export interface GrowthRow {
  cs: string;
  months: MonthCell[]; // index 0 = Januari
  total: Capaian;
}

export interface GrowthReport {
  tahun: number;
  lastMonth: number; // bulan terakhir yang sudah berjalan (1-12)
  rows: GrowthRow[];
  prevDecember: Map<string, number>; // box Desember tahun sebelumnya per CS, untuk pertumbuhan Januari
}

export async function growthReport(ds: Dataset, tahun: number): Promise<GrowthReport> {
  const today = todayWib();
  const lastMonth = tahun < +today.slice(0, 4) ? 12 : tahun > +today.slice(0, 4) ? 0 : +today.slice(5, 7);
  const crmOnly = (o: { channel: string }) => o.channel.startsWith('CRM');
  const [targets] = await Promise.all([listYear(tahun)]);
  const perCs = capaianPerCs(ds, `${tahun}-01-01`, `${tahun}-12-31`, (o) => o.date.slice(5, 7), crmOnly).filter((r) => r.tim === 'CRM');
  const prev = capaianPerCs(ds, `${tahun - 1}-12-01`, `${tahun - 1}-12-31`, () => '12', crmOnly);
  const names = [...new Set([...perCs.map((r) => r.cs.toUpperCase()), ...targets.map((t) => t.cs.toUpperCase())])];

  const rows = names
    .map((name) => {
      const cap = perCs.find((r) => r.cs.toUpperCase() === name);
      const months = Array.from({ length: 12 }, (_, i) => {
        const c = cap?.byKey.get(String(i + 1).padStart(2, '0')) ?? emptyCapaian();
        const t = targets.find((x) => x.cs.toUpperCase() === name && x.bulan === i + 1);
        return { ...c, targetAlamat: t?.targetAlamat ?? null, targetBox: t?.targetBox ?? null };
      });
      return { cs: cap?.cs ?? name, months, total: cap?.total ?? emptyCapaian() };
    })
    .sort((a, b) => b.total.qty - a.total.qty);
  return {
    tahun,
    lastMonth,
    rows,
    prevDecember: new Map(prev.map((r) => [r.cs.toUpperCase(), r.total.qty])),
  };
}

/** % pertumbuhan box bulan `m` (0-based) dibanding bulan sebelumnya; null bila bulan sebelumnya 0. */
export function growthOf(r: GrowthReport, row: GrowthRow, m: number): number | null {
  const before = m === 0 ? (r.prevDecember.get(row.cs.toUpperCase()) ?? 0) : row.months[m - 1].qty;
  return before > 0 ? row.months[m].qty / before - 1 : null;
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
