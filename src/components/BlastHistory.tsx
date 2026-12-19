import Form from 'next/form';
import Link from 'next/link';
import { blastProductLabel, BLAST_PRODUCTS, BlastRecord } from '@/lib/blastingForm';
import { SearchParams, withParams } from '@/lib/params';
import { formatDate, formatNumber } from '@/utils/formatters';
import { AutoSubmitSelect } from './ShellControls';

const DAY_MS = 86_400_000;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);

interface DataHistory {
  cs: string;
  produk: string;
  data: string;
  last: BlastRecord; // blast terakhir untuk data ini
  times: number;
  terblast: number;
  dates: string[]; // tanggal blast, terbaru dulu
}

/** Status "kapan terakhir di-blast": hijau baru saja, kuning mulai lama, merah sudah lama tidak di-blast. */
function Freshness({ days }: { days: number }) {
  const text = days <= 0 ? 'Hari ini' : days === 1 ? 'Kemarin' : `${days} hari lalu`;
  const tone = days <= 3 ? 'success' : days <= 7 ? 'info' : days <= 14 ? 'warning' : 'danger';
  return <span className={`pill tone-${tone}`}>{text}</span>;
}

/**
 * Riwayat blast per data (segmen) per CS: kapan terakhir di-blast, berapa kali, total ter-blast.
 * Paling lama tidak di-blast di atas, untuk menentukan jadwal blast hari berikutnya tanpa export.
 */
export function BlastHistory({ records, today, sp, days }: { records: BlastRecord[]; today: string; sp: SearchParams; days: number }) {
  const cs = typeof sp.riwayat_cs === 'string' ? sp.riwayat_cs : '';
  const produk = typeof sp.riwayat_produk === 'string' ? sp.riwayat_produk : '';
  const csNames = [...new Set(records.map((r) => r.cs))].sort();

  const groups = new Map<string, DataHistory>();
  for (const r of records) {
    if ((cs && r.cs !== cs) || (produk && r.produk !== produk)) continue;
    const key = `${r.cs}|${r.produk}|${r.data.trim().toLowerCase()}`;
    const g = groups.get(key);
    if (!g) groups.set(key, { cs: r.cs, produk: r.produk, data: r.data.trim() || '(tanpa keterangan data)', last: r, times: 1, terblast: r.terblast, dates: [r.tanggal] });
    else {
      g.times++;
      g.terblast += r.terblast;
      g.dates.push(r.tanggal);
      if (r.tanggal > g.last.tanggal) g.last = r;
    }
  }
  const rows = [...groups.values()]
    .map((g) => ({ ...g, dates: [...new Set(g.dates)].sort().reverse() }))
    .sort((a, b) => (a.last.tanggal < b.last.tanggal ? -1 : a.last.tanggal > b.last.tanggal ? 1 : a.cs.localeCompare(b.cs)));
  const stale = rows.filter((r) => daysBetween(r.last.tanggal, today) > 7).length;
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - (days - 1) * 86_400_000).toISOString().slice(0, 10);

  return (
    <section className="table-card">
      <Form action="" className="filter-bar boxed">
        {/* rentang tanggal (filter dari-sampai di atas) tetap dipertahankan */}
        {['dari', 'sampai'].map((k) => typeof sp[k] === 'string' && <input key={k} type="hidden" name={k} value={sp[k] as string} />)}
        <div className="blast-history-title">
          <strong>Riwayat Blast per Data</strong>
          <span className="muted-small">
            {days} hari ({formatDate(from)} - {formatDate(today)}) · paling lama tidak di-blast di atas{stale ? ` · ${formatNumber(stale)} data > 7 hari belum di-blast lagi` : ''}
          </span>
        </div>
        <label className="field">
          <span>CS</span>
          <AutoSubmitSelect name="riwayat_cs" defaultValue={cs}>
            <option value="">Semua CS</option>
            {csNames.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </AutoSubmitSelect>
        </label>
        <label className="field">
          <span>Produk</span>
          <AutoSubmitSelect name="riwayat_produk" defaultValue={produk}>
            <option value="">Semua produk</option>
            {BLAST_PRODUCTS.map((p) => (
              <option key={p.code} value={p.code}>
                {p.label}
              </option>
            ))}
          </AutoSubmitSelect>
        </label>
      </Form>
      {rows.length === 0 ? (
        <div className="empty">Belum ada blasting dalam rentang ini{cs ? ` untuk ${cs}` : ''}.</div>
      ) : (
        <div className="table-wrapper">
          <table className="data-table compact crm-result">
            <thead>
              <tr>
                <th>Data</th>
                <th>Produk</th>
                <th>CS</th>
                <th>Terakhir di-blast</th>
                <th className="num">Berapa kali</th>
                <th className="num">Total ter-blast</th>
                <th>Blast terakhir</th>
                <th>Tanggal blast sebelumnya</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.cs}|${r.produk}|${r.data}`}>
                  <td>
                    <strong>{r.data}</strong>
                  </td>
                  <td className="nowrap">{blastProductLabel(r.produk)}</td>
                  <td>
                    <Link className="link" href={withParams('/blasting/riwayat', sp, { riwayat_cs: r.cs })}>
                      {r.cs}
                    </Link>
                  </td>
                  <td className="nowrap">
                    <Freshness days={daysBetween(r.last.tanggal, today)} />
                    <div className="muted-small">{formatDate(r.last.tanggal)}</div>
                  </td>
                  <td className="num">{formatNumber(r.times)}x</td>
                  <td className="num">{formatNumber(r.terblast)}</td>
                  <td>
                    {r.last.tipe}
                    {r.last.ritme && <span className="muted-small"> · {r.last.ritme}</span>}
                    <div className="muted-small">
                      {formatNumber(r.last.terblast)} dari {formatNumber(r.last.jumlah)} ter-blast
                    </div>
                  </td>
                  <td className="muted-small">
                    {r.dates
                      .slice(1, 5)
                      .map((d) => formatDate(d))
                      .join(', ') || '-'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
