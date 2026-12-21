import Form from 'next/form';
import Link from 'next/link';
import type { SearchParams } from '@/lib/params';
import { DateRange, rangePresets } from '@/lib/range';
import { formatDate } from '@/utils/formatters';
import { RangePresetSelect } from './RangePresetSelect';

/**
 * Baris filter ringkas (satu kartu, satu baris): Periode cepat, Dari, Sampai, Terapkan, lalu filter lain halaman (children)
 * dan Reset. Parameter lain di URL ikut dipertahankan (kecuali `drop`). Export di halaman mengikuti rentang yang sama.
 */
export function RangeFilter({
  path,
  sp,
  range,
  today,
  drop = [],
  note,
  allFrom,
  children,
}: {
  path: string;
  sp: SearchParams;
  range: DateRange;
  today: string;
  drop?: string[];
  note?: React.ReactNode;
  allFrom?: string; // bila diisi, ada pilihan cepat "Semua data" (allFrom s.d. hari ini)
  children?: React.ReactNode; // filter lain halaman (produk, CS, dst.), tampil di baris yang sama
}) {
  const skip = new Set(['dari', 'sampai', 'bulan', 'page', ...drop]);
  const keep = Object.entries(sp).flatMap(([k, v]) => (skip.has(k) || v === undefined ? [] : (Array.isArray(v) ? v : [v]).map((x) => [k, x] as const)));
  const href = (dari: string, sampai: string) => {
    const q = new URLSearchParams(keep.map(([k, v]) => [k, v]));
    q.set('dari', dari);
    q.set('sampai', sampai);
    return `${path}?${q.toString()}`;
  };
  const presets = [...(allFrom ? [{ label: 'Semua data', dari: allFrom, sampai: today }] : []), ...rangePresets(today)];
  const active = presets.find((p) => p.dari === range.dari && p.sampai === range.sampai);
  const title = `${formatDate(range.dari)} - ${formatDate(range.sampai)}${typeof note === 'string' ? ` · ${note}` : ''}`;
  return (
    <div className="range-filter" title={title}>
      <Form action={path} className="range-form">
        {keep.map(([k, v], i) => (
          <input key={`${k}-${i}`} type="hidden" name={k} value={v} />
        ))}
        <label className="field range-preset">
          <span>Periode</span>
          <RangePresetSelect options={presets.map((p) => ({ label: p.label, href: href(p.dari, p.sampai) }))} value={active ? href(active.dari, active.sampai) : ''} />
        </label>
        <label className="field range-date">
          <span>Dari tanggal</span>
          <input className="input-text" type="date" name="dari" defaultValue={range.dari} key={`d${range.dari}`} required />
        </label>
        <label className="field range-date">
          <span>Sampai tanggal</span>
          <input className="input-text" type="date" name="sampai" defaultValue={range.sampai} key={`s${range.sampai}`} required />
        </label>
        <button type="submit" className="btn-apply">
          Terapkan
        </button>
      </Form>
      {children && <div className="range-extra">{children}</div>}
      <Link className="range-reset" href={path} title="Kembalikan semua filter ke awal">
        Reset
      </Link>
    </div>
  );
}
