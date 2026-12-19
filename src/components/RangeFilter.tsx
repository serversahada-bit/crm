import Form from 'next/form';
import Link from 'next/link';
import { CalendarRange } from 'lucide-react';
import type { SearchParams } from '@/lib/params';
import { DateRange, rangePresets } from '@/lib/range';
import { formatDate } from '@/utils/formatters';

/**
 * Filter "dari tanggal - sampai tanggal" + pilihan cepat, dipakai semua halaman. Parameter lain di URL ikut dipertahankan
 * (kecuali `drop`, mis. halaman / bulan lama). Export di halaman mengikuti rentang yang sama.
 */
export function RangeFilter({
  path,
  sp,
  range,
  today,
  drop = [],
  note,
  allFrom,
}: {
  path: string;
  sp: SearchParams;
  range: DateRange;
  today: string;
  drop?: string[];
  note?: React.ReactNode;
  allFrom?: string; // bila diisi, ada pilihan cepat "Semua data" (allFrom s.d. hari ini)
}) {
  const skip = new Set(['dari', 'sampai', 'bulan', 'page', ...drop]);
  const keep = Object.entries(sp).flatMap(([k, v]) => (skip.has(k) || v === undefined ? [] : (Array.isArray(v) ? v : [v]).map((x) => [k, x] as const)));
  const href = (dari: string, sampai: string) => {
    const q = new URLSearchParams(keep.map(([k, v]) => [k, v]));
    q.set('dari', dari);
    q.set('sampai', sampai);
    return `${path}?${q.toString()}`;
  };
  return (
    <div className="range-filter">
      <Form action={path} className="range-form">
        {keep.map(([k, v], i) => (
          <input key={`${k}-${i}`} type="hidden" name={k} value={v} />
        ))}
        <CalendarRange size={16} className="range-icon" aria-hidden />
        <label className="field">
          <span>Dari tanggal</span>
          <input className="input-text" type="date" name="dari" defaultValue={range.dari} key={`d${range.dari}`} required />
        </label>
        <label className="field">
          <span>Sampai tanggal</span>
          <input className="input-text" type="date" name="sampai" defaultValue={range.sampai} key={`s${range.sampai}`} required />
        </label>
        <button type="submit" className="btn-primary-gradient">
          Terapkan
        </button>
      </Form>
      <div className="range-presets">
        {[...(allFrom ? [{ label: 'Semua data', dari: allFrom, sampai: today }] : []), ...rangePresets(today)].map((p) => (
          <Link key={p.label} className={`range-chip${p.dari === range.dari && p.sampai === range.sampai ? ' active' : ''}`} href={href(p.dari, p.sampai)}>
            {p.label}
          </Link>
        ))}
        <span className="muted-small range-label">
          {formatDate(range.dari)} - {formatDate(range.sampai)}
          {note ? <> · {note}</> : null}
        </span>
      </div>
    </div>
  );
}
