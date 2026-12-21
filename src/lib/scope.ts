// Batas data per peran: Admin / SPV / Koordinator melihat semua data; CS hanya datanya sendiri, yaitu customer
// pegangannya (CRM hasil Pembagian) ditambah customer & order yang dia layani (nama CS di order).
// Dipakai halaman dan route export supaya CS tidak bisa melihat / mengunduh data CS lain.
import { cache } from 'react';
import { getCurrentUser } from './auth';
import { csKey } from './capaian';
import type { RowDataPacket } from 'mysql2';
import { CustomerView, getView, memo } from './dataset';
import { pool } from './db';
import { isAdminRole } from './roles';

export interface Scope {
  all: boolean; // true = admin, semua data
  key: string; // kunci nama CS (kata pertama huruf kecil, lihat csKey), '' bila admin
  name: string; // nama CS di akun, mis. "Sherly"
}

/** CS tanpa nama CS di akunnya tidak cocok dengan data siapa pun. */
const NO_MATCH = '__tanpa_nama_cs__';

/** Batas data user yang sedang login (sekali per request). */
export const getScope = cache(async (): Promise<Scope> => {
  const me = await getCurrentUser();
  if (!me || isAdminRole(me.role)) return { all: true, key: '', name: '' };
  const name = (me.namaCs ?? '').trim();
  return { all: false, key: csKey(name) || NO_MATCH, name };
});

/** Nama CS / CRM ini milik user tsb? (admin: selalu ya). */
export const ownName = (s: Scope, name: string | null | undefined) => s.all || csKey(name ?? '') === s.key;

/**
 * View customer yang hanya berisi pegangan + customer yang dilayani CS ini (beserta seluruh order customer tsb),
 * disimpan per view sampai data dimuat ulang. Admin: view apa adanya.
 */
export function scopeView(view: CustomerView, s: Scope): CustomerView {
  if (s.all) return view;
  return memo(view, `scope|${s.key}`, () => {
    const served = new Set(view.orders.filter((o) => csKey(o.cs) === s.key).map((o) => o.phone));
    const customers = view.customers.filter((c) => csKey(c.crm) === s.key || served.has(c.phone));
    const phones = new Set(customers.map((c) => c.phone));
    const orders = view.orders.filter((o) => phones.has(o.phone));
    return { ...view, customers, orders, byPhone: new Map(customers.map((c) => [c.phone, c])), cache: new Map() };
  });
}

/** getView yang sudah dibatasi sesuai peran user. */
export async function getScopedView(filter?: string, periode = '') {
  const [{ ds, view }, scope] = await Promise.all([getView(filter, periode), getScope()]);
  return { ds, view: scopeView(view, scope), scope };
}

/** No. HP customer milik CS ini (pegangan + yang dilayani), untuk menyaring data di luar view (retur, transaksi). */
export async function ownPhones(s: Scope): Promise<Set<string> | null> {
  if (s.all) return null;
  const { view } = await getView('all');
  return new Set(scopeView(view, s).customers.map((c) => c.phone));
}

export interface OwnFilter {
  order: (o: { cs: string; phone: string }) => boolean; // order yang dia layani atau milik customer pegangannya
  cs: (name: string | null | undefined) => boolean; // nama CS di data input (blasting, respon, nomor, aktivitas)
  key: string;
}

/** Penyaring data milik CS untuk laporan & data input; null = admin (semua data). */
export async function ownFilter(s: Scope): Promise<OwnFilter | null> {
  if (s.all) return null;
  const phones = (await ownPhones(s)) ?? new Set<string>();
  return { order: (o) => ownName(s, o.cs) || phones.has(o.phone), cs: (n) => ownName(s, n), key: s.key };
}

/** Penyaring milik user yang sedang login (null = admin). */
export async function currentOwnFilter(): Promise<OwnFilter | null> {
  return ownFilter(await getScope());
}

/** Baris data input (blasting, respon, nomor WA, aktivitas) yang boleh dilihat user ini. */
export function ownRows<T>(rows: T[], s: Scope, name: (r: T) => string | null | undefined): T[] {
  return s.all ? rows : rows.filter((r) => ownName(s, name(r)));
}

/** Nama CS yang disimpan: admin bebas mengisi, CS selalu namanya sendiri. */
export const csValue = (s: Scope, typed: string) => (s.all ? typed : s.name);

/**
 * Baris `id` di tabel input ini milik user tsb? (admin: selalu ya). `table` & `column` hanya konstanta dari kode,
 * bukan dari input user.
 */
export async function ownsRow(s: Scope, table: string, column: string, id: number): Promise<boolean> {
  if (s.all) return true;
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT \`${column}\` AS nama FROM \`${table}\` WHERE id = ?`, [id]);
  return rows.length > 0 && ownName(s, String(rows[0].nama ?? ''));
}

export const NOT_OWN = 'Data ini milik CS lain, tidak bisa diubah.';

/** Kampanye untuk CS: hanya customer kampanye pegangannya, target dihitung dari jumlah customer tsb. */
export function scopeCampaign<C extends { targetCount: number }, M extends { crm: string }>(s: Scope, c: C, members: M[]): [C, M[]] {
  if (s.all) return [c, members];
  const own = members.filter((m) => ownName(s, m.crm));
  return [{ ...c, targetCount: own.length }, own];
}
