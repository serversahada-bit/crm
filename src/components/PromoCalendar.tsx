import Link from 'next/link';
import { JadwalPromoRecord, jpProductLabel, JpProduct } from '@/lib/jadwalPromoForm';

const PRODUCT_COLOR: Record<JpProduct, string> = {
  GM: 'var(--primary)',
  GMP: 'var(--purple)',
  GMPLUS: 'var(--success)',
  SEREAL: 'var(--warning)',
  GNAIT: 'var(--info)',
  PHENO: 'var(--danger)',
};

const DAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

export interface PromoGroup {
  tanggal: string;
  promo: string;
  program: string;
  peruntukan: string;
  produk: JpProduct[];
}

/** Satu promo bisa dicatat per produk; di kalender digabung jadi satu kartu berisi beberapa produk. */
export function groupPromos(records: JadwalPromoRecord[]): PromoGroup[] {
  const map = new Map<string, PromoGroup>();
  for (const r of records) {
    const key = `${r.tanggal}|${r.promo}|${r.program}`;
    const g = map.get(key);
    if (g) {
      if (!g.produk.includes(r.produk)) g.produk.push(r.produk);
    } else map.set(key, { tanggal: r.tanggal, promo: r.promo, program: r.program, peruntukan: r.peruntukan, produk: [r.produk] });
  }
  return [...map.values()];
}

function Chip({ g }: { g: PromoGroup }) {
  const title = `${g.promo}${g.program ? `\nProgram: ${g.program}` : ''}${g.peruntukan ? `\nUntuk: ${g.peruntukan}` : ''}\nProduk: ${g.produk.map(jpProductLabel).join(', ')}`;
  return (
    <div className="cal-chip" title={title} style={{ borderLeftColor: PRODUCT_COLOR[g.produk[0]] }}>
      <span className="cal-chip-text">{g.promo}</span>
      <span className="cal-dots">
        {g.produk.map((p) => (
          <i key={p} style={{ background: PRODUCT_COLOR[p] }} />
        ))}
      </span>
    </div>
  );
}

/** Kalender satu bulan: promo tampil di tanggal mulai blast-nya, promo all day di atas kalender. */
export function PromoCalendar({ month, records, today }: { month: string; records: JadwalPromoRecord[]; today: string }) {
  const groups = groupPromos(records);
  const allDay = groups.filter((g) => !g.tanggal);
  const [y, m] = month.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const offset = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7; // Senin = 0
  const cells = Array.from({ length: Math.ceil((offset + daysInMonth) / 7) * 7 }, (_, i) => i - offset + 1);
  const products = [...new Set(records.map((r) => r.produk))];

  return (
    <section className="card promo-calendar">
      <div className="card-head">
        <div>
          <h3>Kalender Promo</h3>
          <p>Promo tampil di tanggal mulai blast. Arahkan kursor ke promo untuk melihat program, peruntukan, dan produknya.</p>
        </div>
        {products.length > 0 && (
          <div className="legend">
            {products.map((p) => (
              <span key={p}>
                <i style={{ background: PRODUCT_COLOR[p] }} /> {jpProductLabel(p)}
              </span>
            ))}
          </div>
        )}
      </div>

      {allDay.length > 0 && (
        <div className="cal-allday">
          <strong>Sepanjang bulan</strong>
          {allDay.map((g) => (
            <Chip key={`${g.promo}|${g.program}`} g={g} />
          ))}
        </div>
      )}

      {groups.length === 0 ? (
        <div className="empty">
          Belum ada jadwal promo bulan ini. Klik <strong>Upload File</strong> atau <strong>Tambah Promo</strong> di bawah.
        </div>
      ) : (
        <div className="cal-grid">
          {DAYS.map((d) => (
            <div key={d} className="cal-dow">
              {d}
            </div>
          ))}
          {cells.map((day, i) => {
            if (day < 1 || day > daysInMonth) return <div key={i} className="cal-cell out" />;
            const date = `${month}-${String(day).padStart(2, '0')}`;
            const list = groups.filter((g) => g.tanggal === date);
            return (
              <div key={i} className={`cal-cell${date === today ? ' today' : ''}${date < today ? ' past' : ''}`}>
                <span className="cal-day">{day}</span>
                {list.map((g) => (
                  <Chip key={`${g.promo}|${g.program}`} g={g} />
                ))}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

/** Ringkasan untuk Dashboard: promo bulan ini yang belum lewat (paling dekat dulu) + promo sepanjang bulan. */
export function UpcomingPromos({ records, today }: { records: JadwalPromoRecord[]; today: string }) {
  const groups = groupPromos(records);
  const list = [...groups.filter((g) => !g.tanggal), ...groups.filter((g) => g.tanggal >= today).sort((a, b) => (a.tanggal < b.tanggal ? -1 : 1))].slice(0, 6);
  if (!list.length) {
    return (
      <p className="muted-small">
        Belum ada jadwal promo bulan ini. <Link className="link" href="/jadwal-promo/tabel">Isi di Tabel Jadwal →</Link>
      </p>
    );
  }
  const fmt = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return (
    <ul className="promo-upcoming">
      {list.map((g) => (
        <li key={`${g.tanggal}|${g.promo}|${g.program}`}>
          <span className={`promo-date${g.tanggal === today ? ' today' : ''}`}>{g.tanggal ? fmt.format(new Date(`${g.tanggal}T00:00:00Z`)) : 'Sebulan'}</span>
          <span className="promo-name">
            {g.promo}
            <small>{g.produk.map(jpProductLabel).join(', ')}</small>
          </span>
        </li>
      ))}
    </ul>
  );
}
