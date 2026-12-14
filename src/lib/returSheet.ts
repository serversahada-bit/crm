// Data retur dari sheet admin / FF ("Retur <Bulan> 2026", tab "Retur wh madiun", kolom NOMOR RESI). Tabel tracking ekspedisi
// berhenti terisi sejak ±21 Sep 2026, jadi retur terbaru diambil langsung dari sheet FF: admin cukup menempel link sheet sekali,
// CRM membaca ulang setiap data dimuat ulang. Sheet harus dibagikan "Siapa saja yang memiliki link" (Viewer).
// Resi hasil baca disimpan di crm_retur_resi, jadi bila sheet sementara gagal dibaca, data sinkron terakhir tetap dipakai.
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { nowWib, pool } from './db';

export const SOURCE_TABLE = 'crm_retur_sumber';
export const SHEET_RESI_TABLE = 'crm_retur_resi';

/** Sheet dibaca ulang paling cepat tiap N ms (data dimuat ulang tiap ±10 menit). */
const SYNC_MIN_INTERVAL_MS = 5 * 60 * 1000;
const FETCH_TIMEOUT_MS = 60_000;

export interface ReturSource {
  id: number;
  label: string;
  url: string;
  sheetId: string;
  gid: string; // '' = tab pertama
  syncedAt: string | null; // sinkron terakhir yang berhasil (WIB)
  resiCount: number;
  error: string; // pesan gagal sinkron terakhir; '' bila berhasil
  by: string;
}

const ready = globalThis as unknown as { crmReturSheetTables?: Promise<void>; crmReturSheetSync?: Promise<void>; crmReturSheetSyncedAt?: number };

function ensureTables(): Promise<void> {
  ready.crmReturSheetTables ??= Promise.all([
    pool.query(
      `CREATE TABLE IF NOT EXISTS ${SOURCE_TABLE} (
         id INT AUTO_INCREMENT PRIMARY KEY,
         label VARCHAR(100) NOT NULL,
         url VARCHAR(500) NOT NULL,
         sheet_id VARCHAR(100) NOT NULL,
         gid VARCHAR(20) NOT NULL DEFAULT '',
         sinkron_pada DATETIME NULL,
         jumlah_resi INT NOT NULL DEFAULT 0,
         error VARCHAR(300) NOT NULL DEFAULT '',
         dibuat_oleh VARCHAR(50) NULL,
         dibuat_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`,
    ),
    pool.query(
      `CREATE TABLE IF NOT EXISTS ${SHEET_RESI_TABLE} (
         sumber_id INT NOT NULL,
         resi VARCHAR(40) NOT NULL,
         tanggal DATE NULL COMMENT 'tanggal retur / scan kedatangan di sheet',
         PRIMARY KEY (sumber_id, resi),
         KEY idx_${SHEET_RESI_TABLE}_resi (resi)
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`,
    ),
  ])
    .then(() => undefined)
    .catch((err) => {
      ready.crmReturSheetTables = undefined;
      throw err;
    });
  return ready.crmReturSheetTables;
}

/** Link Google Sheet -> id file & gid tab. null bila bukan link Google Sheet. */
export function parseSheetUrl(url: string): { sheetId: string; gid: string } | null {
  const id = url.match(/docs\.google\.com\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})/)?.[1];
  if (!id) return null;
  const gid = url.match(/[#?&]gid=(\d+)/)?.[1] ?? '';
  return { sheetId: id, gid };
}

/** Parser CSV (RFC 4180): sel boleh berisi koma, kutip ganda, dan baris baru. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/** "01/07/26 14:56:08", "01/07/2026", "2026-07-01" -> "2026-07-01"; selain itu null. */
function sheetDate(raw: string): string | null {
  const s = raw.trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})\b/);
  if (!dmy) return null;
  const year = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
  const [d, m] = [Number(dmy[1]), Number(dmy[2])];
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

const RESI_RE = /^[A-Z0-9][A-Z0-9-]{6,39}$/;
const norm = (s: string) => s.replace(/\s+/g, ' ').trim().toUpperCase();

/**
 * Ambil resi retur dari isi sheet. Kolom resi = judul "NOMOR RESI" (atau judul lain berisi "RESI" yang bukan kolom bantu
 * "... BY STATUS" / "... BY KEDATANGAN"); tanggal dari "TANGGAL RETUR" bila terisi, selain itu kolom tanggal pertama.
 */
export function extractSheetResi(rows: string[][]): { resi: Map<string, string | null>; error?: string } {
  const isHelper = (h: string) => /BY STATUS|BY KEDATANGAN|BERDASARKAN/.test(h);
  let headerRow = -1;
  let resiCol = -1;
  for (let r = 0; r < Math.min(rows.length, 20) && resiCol < 0; r++) {
    const cells = rows[r].map(norm);
    const exact = cells.findIndex((h) => h === 'NOMOR RESI' || h === 'NO RESI' || h === 'RESI');
    const loose = cells.findIndex((h) => h.includes('RESI') && !isHelper(h) && h.length <= 30);
    if (exact >= 0 || loose >= 0) [headerRow, resiCol] = [r, exact >= 0 ? exact : loose];
  }
  if (resiCol < 0) return { resi: new Map(), error: 'Kolom "NOMOR RESI" tidak ditemukan di 20 baris pertama sheet.' };

  const header = rows[headerRow].map(norm);
  const returDateCol = header.findIndex((h) => h === 'TANGGAL RETUR');
  const dateCol = header.findIndex((h) => h.startsWith('TANGGAL'));
  const resi = new Map<string, string | null>();
  for (const row of rows.slice(headerRow + 1)) {
    const value = norm(row[resiCol] ?? '').replace(/\s/g, '');
    if (!RESI_RE.test(value)) continue; // kosong, #N/A, catatan, dll.
    const date = sheetDate(row[returDateCol] ?? '') ?? sheetDate(row[dateCol] ?? '');
    if (!resi.has(value) || (date && !resi.get(value))) resi.set(value, date);
  }
  return { resi };
}

/** Unduh tab sheet sebagai CSV. Sheet yang belum dibagikan lewat link mengembalikan halaman login Google (HTML). */
async function fetchSheetCsv(sheetId: string, gid: string): Promise<string> {
  const url = `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv${gid ? `&gid=${gid}` : ''}`;
  const res = await fetch(url, { redirect: 'follow', cache: 'no-store', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  const type = res.headers.get('content-type') ?? '';
  if (res.status === 404) throw new Error('Sheet / tab tidak ditemukan (cek link-nya).');
  if (res.status === 401 || res.status === 403 || res.url.includes('accounts.google.com') || type.includes('text/html')) {
    throw new Error('Sheet belum bisa dibaca: bagikan sheet ke "Siapa saja yang memiliki link" (Viewer).');
  }
  if (!res.ok) throw new Error(`Google Sheet membalas HTTP ${res.status}.`);
  return res.text();
}

function toSource(row: RowDataPacket): ReturSource {
  return {
    id: row.id,
    label: row.label,
    url: row.url,
    sheetId: row.sheet_id,
    gid: row.gid,
    syncedAt: row.sinkron_pada ?? null,
    resiCount: row.jumlah_resi,
    error: row.error ?? '',
    by: row.dibuat_oleh ?? '',
  };
}

export async function listSources(): Promise<ReturSource[]> {
  await ensureTables();
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT * FROM ${SOURCE_TABLE} ORDER BY id DESC`);
  return rows.map(toSource);
}

/** Baca satu sumber dan ganti resi tersimpannya. Gagal = resi lama tetap dipakai, pesan gagal dicatat. */
async function syncSource(src: ReturSource): Promise<void> {
  try {
    const { resi, error } = extractSheetResi(parseCsv(await fetchSheetCsv(src.sheetId, src.gid)));
    if (error) throw new Error(error);
    if (!resi.size) throw new Error('Tidak ada resi yang terbaca di kolom NOMOR RESI.');
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.query(`DELETE FROM ${SHEET_RESI_TABLE} WHERE sumber_id = ?`, [src.id]);
      const values = [...resi].map(([r, d]) => [src.id, r, d]);
      for (let i = 0; i < values.length; i += 2000) {
        await conn.query(`INSERT INTO ${SHEET_RESI_TABLE} (sumber_id, resi, tanggal) VALUES ?`, [values.slice(i, i + 2000)]);
      }
      await conn.query(`UPDATE ${SOURCE_TABLE} SET sinkron_pada = ?, jumlah_resi = ?, error = '' WHERE id = ?`, [nowWib(), resi.size, src.id]);
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    const message = (err instanceof Error ? err.message : String(err)).slice(0, 300);
    console.error(`[crm] Sinkron sheet retur "${src.label}" gagal:`, message);
    await pool.query(`UPDATE ${SOURCE_TABLE} SET error = ? WHERE id = ?`, [message, src.id]).catch(() => undefined);
  }
}

/** Baca ulang semua sheet retur (paling banyak satu proses sekaligus). `force` = abaikan jeda minimal. Tidak pernah melempar error. */
export function syncSources(force = false): Promise<void> {
  if (!force && ready.crmReturSheetSyncedAt && Date.now() - ready.crmReturSheetSyncedAt < SYNC_MIN_INTERVAL_MS) {
    return Promise.resolve();
  }
  ready.crmReturSheetSync ??= (async () => {
    try {
      for (const src of await listSources()) await syncSource(src);
      ready.crmReturSheetSyncedAt = Date.now();
    } catch (err) {
      console.error('[crm] Sinkron sheet retur gagal:', err);
    }
  })().finally(() => {
    ready.crmReturSheetSync = undefined;
  });
  return ready.crmReturSheetSync;
}

/** Semua resi retur dari sheet FF (sinkron terakhir), dengan tanggal retur paling awal. */
export async function loadSheetResi(): Promise<Map<string, { tanggal: string | null; label: string }>> {
  await ensureTables();
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT r.resi, MIN(r.tanggal) AS tanggal, MIN(s.label) AS label
       FROM ${SHEET_RESI_TABLE} r JOIN ${SOURCE_TABLE} s ON s.id = r.sumber_id
      GROUP BY r.resi`,
  );
  return new Map(rows.map((r) => [String(r.resi), { tanggal: r.tanggal ?? null, label: r.label }]));
}

export async function addSource(url: string, label: string, by: string): Promise<{ id: number } | { error: string }> {
  const parsed = parseSheetUrl(url);
  if (!parsed) return { error: 'Link harus link Google Sheet (https://docs.google.com/spreadsheets/d/...).' };
  await ensureTables();
  const [dup] = await pool.query<RowDataPacket[]>(`SELECT id FROM ${SOURCE_TABLE} WHERE sheet_id = ? AND gid = ?`, [parsed.sheetId, parsed.gid]);
  if (dup.length) return { error: 'Sheet / tab ini sudah terdaftar.' };
  const [res] = await pool.query<ResultSetHeader>(
    `INSERT INTO ${SOURCE_TABLE} (label, url, sheet_id, gid, dibuat_oleh) VALUES (?, ?, ?, ?, ?)`,
    [label, url.slice(0, 500), parsed.sheetId, parsed.gid, by],
  );
  return { id: res.insertId };
}

/** Sinkron satu sumber sekarang juga (dipakai setelah link ditambahkan). */
export async function syncSourceById(id: number): Promise<ReturSource | null> {
  const src = (await listSources()).find((s) => s.id === id);
  if (!src) return null;
  await syncSource(src);
  return (await listSources()).find((s) => s.id === id) ?? null;
}

export async function deleteSource(id: number): Promise<void> {
  await ensureTables();
  await pool.query(`DELETE FROM ${SHEET_RESI_TABLE} WHERE sumber_id = ?`, [id]);
  await pool.query(`DELETE FROM ${SOURCE_TABLE} WHERE id = ?`, [id]);
}
