// Pembagian otomatis customer baru dari CSO (CS akuisisi) ke tim CRM.
// Disimpan di tabel milik aplikasi ini; kolom data_customer.crm (diisi sistem lain) tidak diubah.
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { DISTRIBUTION_START, DISTRIBUTION_WAIT_DAYS } from './config';
import type { Customer, Dataset } from './dataset';
import { ensureColumns, nowWib, pool, sourcePool } from './db';
import {
  isRouteProduct,
  isWilayah,
  matchesRule,
  matchesWilayah,
  MemberRule,
  RouteProduct,
  routeProductOf,
  Wilayah,
  wilayahOf,
} from './pembagianRules';

export const ASSIGNMENT_TABLE = 'crm_pembagian';
export const TEAM_TABLE = 'crm_tim';
export const SETTING_TABLE = 'crm_pengaturan';

/** Mode pembagian: otomatis tiap data dimuat, atau manual (sistem mengusulkan, admin menekan tombol). */
export type DistributionMode = 'otomatis' | 'manual';

export interface Assignment {
  phone: string;
  crm: string;
  cso: string; // CS order pertama
  firstDate: string; // tanggal order pertama (YYYY-MM-DD)
  method: 'otomatis' | 'manual';
  by: string | null; // username yang membagi manual
  at: string; // waktu dibagikan
}

export interface TeamMember extends MemberRule {
  nama: string;
  aktif: boolean;
  porsi: number; // bobot jatah harian (1 = normal, 2 = dua kali lipat, 0 = tidak menerima)
  liburMulai: string | null; // cuti / sakit: tidak menerima customer dari tanggal ini...
  liburSampai: string | null; // ...sampai tanggal ini (inklusif)
  catatan: string;
}

/** Anggota yang menerima customer baru pada tanggal `date` (aktif, porsi > 0, tidak sedang cuti / sakit). */
export function isAvailable(m: TeamMember, date: string): boolean {
  const onLeave = !!m.liburSampai && date <= m.liburSampai && (!m.liburMulai || date >= m.liburMulai);
  return m.aktif && m.porsi > 0 && !onLeave;
}

/** Status paket diterima di tabel tracking. */
const DELIVERED = ['Selesai', 'Completed', 'DELIVERED', 'Sampai Tujuan'];

const tablesReady = globalThis as unknown as { crmPembagianTablesV3?: Promise<void> };

/** Tabel tim & pembagian di database dataslu, dibuat otomatis jika belum ada. */
function ensureTables(): Promise<void> {
  tablesReady.crmPembagianTablesV3 ??= Promise.all([
    pool.query(
      `CREATE TABLE IF NOT EXISTS ${TEAM_TABLE} (
         id INT AUTO_INCREMENT PRIMARY KEY,
         nama VARCHAR(100) NOT NULL,
         aktif TINYINT(1) NOT NULL DEFAULT 1,
         created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
         UNIQUE KEY uq_${TEAM_TABLE}_nama (nama)
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`,
    ),
    pool.query(
      `CREATE TABLE IF NOT EXISTS ${ASSIGNMENT_TABLE} (
         hp VARCHAR(20) NOT NULL PRIMARY KEY COMMENT 'no. HP customer, format 628xxx',
         crm VARCHAR(100) NOT NULL,
         cso VARCHAR(100) NULL COMMENT 'CS order pertama',
         tgl_order DATE NULL COMMENT 'tanggal order pertama',
         kode_booking VARCHAR(100) NULL,
         cara ENUM('otomatis', 'manual') NOT NULL DEFAULT 'otomatis',
         oleh VARCHAR(50) NULL,
         dibagi_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
         KEY idx_${ASSIGNMENT_TABLE}_crm (crm)
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`,
    ),
    pool.query(
      `CREATE TABLE IF NOT EXISTS ${SETTING_TABLE} (
         kunci VARCHAR(50) NOT NULL PRIMARY KEY,
         nilai VARCHAR(200) NOT NULL,
         diubah_oleh VARCHAR(50) NULL,
         diubah_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`,
    ),
  ])
    // Pembagian semi otomatis (porsi & cuti per anggota) ditambahkan belakangan.
    .then(() =>
      ensureColumns(TEAM_TABLE, {
        porsi: "TINYINT NOT NULL DEFAULT 1 COMMENT 'bobot jatah harian'",
        libur_mulai: 'DATE NULL',
        libur_sampai: "DATE NULL COMMENT 'cuti / sakit sampai tanggal ini'",
        catatan: "VARCHAR(150) NOT NULL DEFAULT ''",
        // Aturan pembagian per anggota (pembagianRules.ts).
        wilayah: "VARCHAR(10) NOT NULL DEFAULT 'semua' COMMENT 'semua / ID / HK'",
        produk: "VARCHAR(100) NOT NULL DEFAULT '' COMMENT 'kategori produk dipisah koma, kosong = semua'",
      }),
    )
    .then(() => undefined)
    .catch((err) => {
      tablesReady.crmPembagianTablesV3 = undefined;
      throw err;
    });
  return tablesReady.crmPembagianTablesV3;
}

function toAssignment(row: RowDataPacket): Assignment {
  return {
    phone: row.hp,
    crm: row.crm,
    cso: row.cso ?? '',
    firstDate: row.tgl_order ?? '',
    method: row.cara,
    by: row.oleh,
    at: row.dibagi_pada,
  };
}

export async function loadAssignments(): Promise<Map<string, Assignment>> {
  await ensureTables();
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT * FROM ${ASSIGNMENT_TABLE}`);
  return new Map(rows.map((row) => [row.hp, toAssignment(row)]));
}

export async function listTeam(): Promise<TeamMember[]> {
  await ensureTables();
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT nama, aktif, porsi, libur_mulai, libur_sampai, catatan, wilayah, produk FROM ${TEAM_TABLE} ORDER BY id`,
  );
  return rows.map((row) => ({
    nama: row.nama,
    aktif: row.aktif === 1,
    porsi: Number(row.porsi ?? 1),
    liburMulai: row.libur_mulai ?? null,
    liburSampai: row.libur_sampai ?? null,
    catatan: row.catatan ?? '',
    wilayah: isWilayah(row.wilayah ?? '') ? row.wilayah : 'semua',
    produk: String(row.produk ?? '')
      .split(',')
      .filter(isRouteProduct),
  }));
}

/** Ubah porsi, jadwal cuti / sakit, catatan, dan aturan wilayah / produk satu anggota. */
export async function updateTeamMember(
  nama: string,
  v: { porsi: number; liburMulai: string | null; liburSampai: string | null; catatan: string; wilayah: Wilayah; produk: RouteProduct[] },
) {
  await ensureTables();
  await pool.query(
    `UPDATE ${TEAM_TABLE} SET porsi = ?, libur_mulai = ?, libur_sampai = ?, catatan = ?, wilayah = ?, produk = ? WHERE nama = ?`,
    [v.porsi, v.liburMulai, v.liburSampai, v.catatan, v.wilayah, v.produk.join(','), nama],
  );
}

/**
 * Pindahkan semua customer yang dipegang `from` ke `to` (mis. "Sherly_fr" -> "Sherly", atau serah terima saat CRM diganti).
 * Tanggal dibagikan tetap (riwayat), pemindah dicatat di kolom oleh. Mengembalikan jumlah customer yang dipindah.
 */
export async function moveCustomers(ds: Dataset, from: string, to: string, by: string): Promise<number> {
  await ensureTables();
  const [res] = await pool.query<ResultSetHeader>(`UPDATE ${ASSIGNMENT_TABLE} SET crm = ?, oleh = ? WHERE crm = ?`, [to, by, from]);
  for (const a of [...ds.assignments.values()]) if (a.crm === from) applyToDataset(ds, a.phone, { ...a, crm: to, by });
  return res.affectedRows;
}

export async function getMode(): Promise<DistributionMode> {
  await ensureTables();
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT nilai FROM ${SETTING_TABLE} WHERE kunci = 'pembagian_mode'`);
  return rows[0]?.nilai === 'manual' ? 'manual' : 'otomatis';
}

export async function setMode(mode: DistributionMode, by: string) {
  await ensureTables();
  await pool.query(
    `INSERT INTO ${SETTING_TABLE} (kunci, nilai, diubah_oleh) VALUES ('pembagian_mode', ?, ?)
     ON DUPLICATE KEY UPDATE nilai = VALUES(nilai), diubah_oleh = VALUES(diubah_oleh)`,
    [mode, by],
  );
}

export async function addTeamMember(nama: string): Promise<boolean> {
  await ensureTables();
  const [result] = await pool.query<ResultSetHeader>(`INSERT IGNORE INTO ${TEAM_TABLE} (nama) VALUES (?)`, [nama]);
  return result.affectedRows > 0;
}

export async function setTeamMemberActive(nama: string, aktif: boolean) {
  await ensureTables();
  await pool.query(`UPDATE ${TEAM_TABLE} SET aktif = ? WHERE nama = ?`, [aktif ? 1 : 0, nama]);
}

/** Hapus dari tim. Customer yang sudah dibagikan ke CRM ini tetap tercatat (riwayat), tidak dipindah. */
export async function removeTeamMember(nama: string) {
  await ensureTables();
  await pool.query(`DELETE FROM ${TEAM_TABLE} WHERE nama = ?`, [nama]);
}

/** Terapkan pembagian ke data di memori agar langsung terlihat tanpa muat ulang. */
function applyToDataset(ds: Dataset, phone: string, assignment: Assignment | null) {
  if (assignment) ds.assignments.set(phone, assignment);
  else ds.assignments.delete(phone);
  const crm = assignment?.crm ?? ds.profiles.get(phone)?.crm ?? '';
  for (const view of ds.views.values()) {
    const c = view.byPhone.get(phone);
    if (c) c.crm = crm;
  }
}

/** Customer baru CSO (order pertama sejak DISTRIBUTION_START) yang belum punya CRM, urut order pertama. */
export function pendingCustomers(ds: Dataset): Customer[] {
  const all = ds.views.get('all')?.customers ?? [];
  return all
    .filter((c) => c.source === 'cso' && c.firstDate >= DISTRIBUTION_START && !ds.assignments.has(c.phone))
    .sort((a, b) => (a.firstDate < b.firstDate ? -1 : a.firstDate > b.firstDate ? 1 : 0));
}

/** Kode booking yang paketnya sudah tercatat diterima di tabel tracking. */
async function deliveredBookings(ids: string[]): Promise<Set<string>> {
  const delivered = new Set<string>();
  for (let i = 0; i < ids.length; i += 1000) {
    const [rows] = await sourcePool.query<RowDataPacket[]>(
      `SELECT d.kode_booking FROM data_transaksi d JOIN tracking t ON t.tracking_id = d.resi
        WHERE d.kode_booking IN (?) AND t.status_paket IN (?)`,
      [ids.slice(i, i + 1000), DELIVERED],
    );
    for (const row of rows) delivered.add(row.kode_booking);
  }
  return delivered;
}

export interface Proposal {
  customer: Customer;
  crm: string; // '' bila tidak ada anggota yang bisa menerima hari ini
  cso: string;
  bookingId: string;
  produk: RouteProduct; // kategori produk order pertama
  wilayah: 'ID' | 'HK';
  /** true = tidak ada anggota yang aturannya cocok & bisa menerima hari ini, jadi dibagikan ke anggota lain. */
  outsideRule: boolean;
}

/** Kode booking order pertama yang nama barangnya Gamamilk Plus ECO (GP Eco dipisah dari GP untuk pembagian). */
async function ecoBookings(ids: string[]): Promise<Set<string>> {
  const eco = new Set<string>();
  for (let i = 0; i < ids.length; i += 1000) {
    const [rows] = await sourcePool.query<RowDataPacket[]>(
      `SELECT kode_booking FROM data_transaksi
        WHERE kode_booking IN (?) AND CONCAT_WS(' ', barang_1, barang, isi_paket) LIKE '%ECO%'`,
      [ids.slice(i, i + 1000)],
    );
    for (const row of rows) eco.add(row.kode_booking);
  }
  return eco;
}

/**
 * Usulan pembagian customer baru CSO yang sudah siap (paket diterima, atau sudah DISTRIBUTION_WAIT_DAYS hari).
 * Semi otomatis: tiap anggota mendapat jatah HARIAN sebanding porsinya; anggota yang cuti / sakit / porsi 0 dilewati,
 * dan setelah kembali tidak menerima "utang" jatah hari-hari ia libur (perhitungan per hari pembagian).
 */
export async function proposeDistribution(ds: Dataset): Promise<{ proposals: Proposal[]; available: TeamMember[] }> {
  const today = nowWib().slice(0, 10);
  const available = (await listTeam()).filter((m) => isAvailable(m, today));
  const pending = pendingCustomers(ds);
  if (!pending.length) return { proposals: [], available };

  const firstOrder = (c: Customer) => ds.ordersByPhone.get(c.phone)![0];
  const delivered = await deliveredBookings(pending.map((c) => firstOrder(c).id));
  const ready = pending.filter((c) => {
    const first = firstOrder(c);
    // Order retur sudah tidak dihitung, jadi tanpa data tracking cukup ditunggu beberapa hari.
    return delivered.has(first.id) || ds.refDay - first.day >= DISTRIBUTION_WAIT_DAYS;
  });

  const eco = await ecoBookings(ready.filter((c) => firstOrder(c).product === 'GMPLUS').map((c) => firstOrder(c).id));

  // Jatah yang sudah diterima hari ini per anggota; berikutnya ke anggota dengan (jatah + 1) / porsi terkecil.
  // Hanya anggota yang aturannya cocok (wilayah + produk order pertama); bila tidak ada yang cocok hari ini,
  // ke anggota yang wilayahnya cocok, lalu ke siapa saja yang menerima, supaya customer tidak tertahan.
  const counts = new Map<string, number>();
  for (const a of ds.assignments.values()) if (a.at.startsWith(today)) counts.set(a.crm, (counts.get(a.crm) ?? 0) + 1);
  const score = (m: TeamMember) => ((counts.get(m.nama) ?? 0) + 1) / m.porsi;
  const proposals = ready.map((c) => {
    const first = firstOrder(c);
    const wilayah = wilayahOf(c.phone);
    const produk = routeProductOf(first.product, eco.has(first.id));
    const byRule = available.filter((m) => matchesRule(m, wilayah, produk));
    const candidates = byRule.length ? byRule : available.filter((m) => matchesWilayah(m, wilayah)).length ? available.filter((m) => matchesWilayah(m, wilayah)) : available;
    let best: TeamMember | null = null;
    for (const m of candidates) if (!best || score(m) < score(best)) best = m;
    if (best) counts.set(best.nama, (counts.get(best.nama) ?? 0) + 1);
    return { customer: c, crm: best?.nama ?? '', cso: first.cs, bookingId: first.id, produk, wilayah, outsideRule: !!best && !byRule.length };
  });
  return { proposals, available };
}

async function distribute(ds: Dataset, force: boolean): Promise<number> {
  // Mode manual: hanya dibagikan saat admin menekan tombol (force).
  if (!force && (await getMode()) === 'manual') return 0;
  const { proposals } = await proposeDistribution(ds);
  const at = nowWib();
  const assigned: Assignment[] = proposals
    .filter((p) => p.crm)
    .map((p) => ({ phone: p.customer.phone, crm: p.crm, cso: p.cso, firstDate: p.customer.firstDate, method: 'otomatis', by: null, at }));
  if (!assigned.length) return 0;

  await pool.query(`INSERT IGNORE INTO ${ASSIGNMENT_TABLE} (hp, crm, cso, tgl_order, kode_booking, cara, dibagi_pada) VALUES ?`, [
    assigned.map((a) => [a.phone, a.crm, a.cso, a.firstDate, ds.ordersByPhone.get(a.phone)![0].id, a.method, at]),
  ]);
  for (const a of assigned) applyToDataset(ds, a.phone, a);
  return assigned.length;
}

const running = globalThis as unknown as { crmDistributing?: Promise<number> };

/**
 * Bagikan customer baru CSO yang sudah siap ke tim CRM. Tanpa `force`, berjalan hanya bila mode otomatis
 * (dipanggil setiap data dimuat). Mengembalikan jumlah customer yang dibagikan.
 */
export function distributeNewCustomers(ds: Dataset, force = false): Promise<number> {
  running.crmDistributing ??= distribute(ds, force).finally(() => {
    running.crmDistributing = undefined;
  });
  return running.crmDistributing;
}

/** Ubah CRM pemegang satu customer secara manual. `crm` kosong = hapus pembagian. */
export async function assignManually(ds: Dataset, phone: string, crm: string, by: string) {
  await ensureTables();
  if (!crm) {
    await pool.query(`DELETE FROM ${ASSIGNMENT_TABLE} WHERE hp = ?`, [phone]);
    applyToDataset(ds, phone, null);
    return;
  }
  const first = ds.ordersByPhone.get(phone)?.[0];
  const assignment: Assignment = {
    phone,
    crm,
    cso: first?.cs ?? '',
    firstDate: first?.date ?? '',
    method: 'manual',
    by,
    at: nowWib(),
  };
  await pool.query(
    `INSERT INTO ${ASSIGNMENT_TABLE} (hp, crm, cso, tgl_order, kode_booking, cara, oleh, dibagi_pada) VALUES (?, ?, ?, ?, ?, 'manual', ?, ?)
     ON DUPLICATE KEY UPDATE crm = VALUES(crm), cara = 'manual', oleh = VALUES(oleh), dibagi_pada = VALUES(dibagi_pada)`,
    [phone, crm, assignment.cso, assignment.firstDate || null, first?.id ?? null, by, assignment.at],
  );
  applyToDataset(ds, phone, assignment);
}
