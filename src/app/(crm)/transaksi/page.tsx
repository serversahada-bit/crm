import { Suspense } from 'react';
import { getScope, ownPhones } from '@/lib/scope';
import Form from 'next/form';
import Link from 'next/link';
import type { RowDataPacket } from 'mysql2';
import { FileSpreadsheet, Search } from 'lucide-react';
import { CACHE_TTL_MS, START_DATE } from '@/lib/config';
import { getDataset } from '@/lib/dataset';
import { pool } from '@/lib/db';
import { classifyChannel, classifyProduct, isCancelled, normalizePhone, parseRupiah, PRODUCT_LABEL } from '@/lib/normalize';
import { intParam, param, SearchParams, withParams } from '@/lib/params';
import { monthRange } from '@/lib/promoForm';
import { buildWhere, EXPORT_MAX_DAYS, returRowIds, selectRows, TransaksiFilter } from '@/lib/transaksi';
import { AutoSubmitSelect } from '@/components/ShellControls';
import { Empty, LoadingBlock, PageHeader, Pagination } from '@/components/ui';
import { formatDate, formatNumber, formatRupiah } from '@/utils/formatters';

const PAGE_SIZE = 50;

/** Jumlah transaksi per filter: menghitung ratusan ribu baris itu lambat, jadi disimpan selama CACHE_TTL_MS. */
const countCache = globalThis as unknown as { crmTransaksiCount?: Map<string, { total: number; at: number }> };

async function countRows(whereSql: string, args: unknown[]): Promise<number> {
  const cache = (countCache.crmTransaksiCount ??= new Map());
  const key = `${whereSql}|${JSON.stringify(args)}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.total;
  const [[{ total }]] = await pool.query<RowDataPacket[]>(`SELECT COUNT(*) AS total FROM data_transaksi WHERE ${whereSql}`, args);
  if (cache.size > 500) cache.clear();
  cache.set(key, { total, at: Date.now() });
  return total;
}

async function TotalCount({ whereSql, args }: { whereSql: string; args: unknown[] }) {
  return <strong>{formatNumber(await countRows(whereSql, args))}</strong>;
}

export default function TransaksiPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <>
      <PageHeader title="Riwayat Transaksi" description="Data order mentah dari tabel data_transaksi, terbaru di atas. Order marketplace (Shopee, TikTok, Lazada, Tokopedia) dan data MP / TikTok (adv CRM:MP, ro MP) tidak ditampilkan." />
      <Suspense fallback={<LoadingBlock label="Memuat transaksi..." />}>
        <Transaksi searchParams={searchParams} />
      </Suspense>
    </>
  );
}

function prevMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

async function Transaksi({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ds = await getDataset(); // daftar resi retur & indeks no. HP sudah ada di memori
  const sp = await searchParams;
  const scope = await getScope();
  const phones = await ownPhones(scope);
  const filter: TransaksiFilter = {
    q: param(sp, 'q'),
    dari: param(sp, 'dari'),
    sampai: param(sp, 'sampai'),
    status: param(sp, 'status'),
    own: phones ? { key: scope.key, phones } : null,
  };
  const { q, dari, sampai, status } = filter;
  const page = intParam(sp, 'page', 1);
  const { whereSql, args } = buildWhere(ds, filter);

  let found: RowDataPacket[];
  let total: number | null = null; // diketahui langsung dari memori; null = dihitung di database (menyusul)
  const returIds = returRowIds(ds, filter);
  if (returIds) {
    // Daftar ribuan resi di IN (...) lambat di MariaDB. Urutan & halaman diambil dari memori, database cukup 1 halaman.
    total = returIds.length;
    const ids = returIds.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE + 1);
    found = ids.length ? (await selectRows('id IN (?)', [ids], PAGE_SIZE + 1, 0))[0] : [];
  } else {
    // Ambil 1 baris lebih untuk tahu ada halaman berikutnya; jumlah total dihitung terpisah agar tabel tidak menunggu.
    [found] = await selectRows(whereSql, args, PAGE_SIZE + 1, (page - 1) * PAGE_SIZE);
  }
  const hasNext = found.length > PAGE_SIZE;
  const rows = found.slice(0, PAGE_SIZE);
  const failed = ds.failedDeliveries;

  // Export Excel memakai filter yang sama; tanpa tanggal = awal bulan s.d. hari ini.
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
  const exportTo = sampai || today;
  const exportFrom = dari || `${exportTo.slice(0, 7)}-01`;
  const exportDays = (Date.parse(exportTo) - Date.parse(exportFrom)) / 86_400_000 + 1;
  const exportHref = withParams('/api/export/transaksi', sp, { page: null, dari: exportFrom, sampai: exportTo });
  const presets: { label: string; range: [string, string] }[] = [
    { label: 'Bulan ini', range: [`${today.slice(0, 7)}-01`, today] },
    { label: 'Bulan lalu', range: monthRange(prevMonth(today.slice(0, 7))) },
  ];

  return (
    <div className="table-card">
      <Form action="" className="filter-bar boxed">
        <label className="field grow">
          <span>Cari</span>
          <div className="input-icon">
            <Search size={15} />
            <input className="input-text" name="q" defaultValue={q} placeholder="Kode booking, resi, nama, atau no. HP..." />
          </div>
        </label>
        <label className="field">
          <span>Dari tanggal</span>
          <input className="input-text" type="date" name="dari" defaultValue={dari} min={START_DATE} />
        </label>
        <label className="field">
          <span>Sampai tanggal</span>
          <input className="input-text" type="date" name="sampai" defaultValue={sampai} min={START_DATE} />
        </label>
        <label className="field">
          <span>Status</span>
          <AutoSubmitSelect name="status" defaultValue={status}>
            <option value="">Semua</option>
            <option value="valid">Valid (tidak batal / retur)</option>
            <option value="batal">Batal (status order)</option>
            <option value="retur">Retur / gagal kirim (tracking)</option>
          </AutoSubmitSelect>
        </label>
        <button type="submit" className="btn-primary-gradient">
          Terapkan
        </button>
      </Form>

      <div className="table-toolbar">
        <span>
          {total !== null ? (
            <strong>{formatNumber(total)}</strong>
          ) : (
            <Suspense fallback={<span className="muted-small">menghitung...</span>}>
              <TotalCount whereSql={whereSql} args={args} />
            </Suspense>
          )}{' '}
          transaksi
        </span>
        <div className="transaksi-export">
          {presets.map((p) => (
            <Link
              key={p.label}
              className={`btn-ghost${p.range[0] === dari && p.range[1] === sampai ? ' active' : ''}`}
              href={withParams('/transaksi', sp, { page: null, dari: p.range[0], sampai: p.range[1] })}
            >
              {p.label}
            </Link>
          ))}
          {exportDays >= 1 && exportDays <= EXPORT_MAX_DAYS ? (
            <a className="btn-primary-gradient" href={exportHref} title="Download transaksi sesuai filter di atas">
              <FileSpreadsheet size={15} /> Export Excel ({formatDate(exportFrom)} - {formatDate(exportTo)})
            </a>
          ) : (
            <span className="muted-small">Export Excel: pilih rentang tanggal maks. {EXPORT_MAX_DAYS} hari.</span>
          )}
        </div>
      </div>

      {rows.length === 0 ? (
        <Empty>Tidak ada transaksi yang cocok.</Empty>
      ) : (
        <div className="table-wrapper">
          <table className="data-table compact">
            <thead>
              <tr>
                <th>Tanggal</th>
                <th>Kode booking</th>
                <th>Nama</th>
                <th>No. HP</th>
                <th>Produk</th>
                <th className="num">Qty</th>
                <th className="num">Total</th>
                <th>CS</th>
                <th>Channel</th>
                <th>Kota</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const phone = normalizePhone(r.contack);
                const retur = r.resi ? failed.get(r.resi) : undefined;
                const cancelled = isCancelled(r.status) || !!retur;
                return (
                  <tr key={r.kode_booking} className={cancelled ? 'row-muted' : undefined}>
                    <td className="nowrap">{r.time_stamp ? formatDate(r.time_stamp) : '-'}</td>
                    <td className="mono">{r.kode_booking}</td>
                    <td>{r.first_name || '-'}</td>
                    <td className="nowrap">
                      {phone ? (
                        <Link className="link" href={`/customers/${phone}?produk=all`}>
                          {r.contack}
                        </Link>
                      ) : (
                        <span className="muted-small">{r.contack || '-'}</span>
                      )}
                    </td>
                    <td>{PRODUCT_LABEL[classifyProduct(r as { barang_1: string; barang: string; isi: string; ket: string })]}</td>
                    <td className="num">{r.jumlah ?? '-'}</td>
                    <td className="num nowrap">{formatRupiah(parseRupiah(r.total_harga))}</td>
                    <td>{r.cs || '-'}</td>
                    <td className="nowrap">{classifyChannel(r.ket, r.tipe_pembayaran, r.adv)}</td>
                    <td>{r.kota || '-'}</td>
                    <td>
                      {retur ? (
                        <>
                          <span className={`pill tone-${retur.kind === 'Retur' ? 'danger' : 'warning'}`}>{retur.kind}</span>
                          {retur.reason && <div className="muted-small">{retur.reason}</div>}
                        </>
                      ) : (
                        <span className={`pill tone-${cancelled ? 'danger' : 'success'}`}>{r.status === '1' ? 'OK' : r.status || '-'}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={page} hasNext={hasNext} href={(p) => withParams('/transaksi', sp, { page: p })} />
    </div>
  );
}
