'use server';

import { refresh } from 'next/cache';
import { requireSuperAdmin, requireUser } from '@/lib/auth';
import { isInputMode, saveDefaultInputMode, saveUserInputMode } from '@/lib/settings';
import { reloadDataset } from '@/lib/dataset';

export async function reloadData() {
  await requireUser();
  try {
    await reloadDataset();
  } catch (err) {
    // Database sedang tidak bisa diakses: tetap tampilkan data terakhir yang berhasil dimuat.
    console.error('[crm] Muat ulang data gagal:', err);
  }
  refresh();
}

// Mode input tabel (Excel / Form) hanya diatur Super Admin: default semua user dan mode khusus per user (sesuai permintaan user tsb).

/** Super Admin: mode untuk akunnya sendiri ('' = ikut default). Dipakai tombol cepat Excel / Form di tabel. */
export async function setMyInputMode(mode: string): Promise<{ error?: string }> {
  const me = await requireSuperAdmin();
  if (mode !== '' && !isInputMode(mode)) return { error: 'Mode tidak dikenal.' };
  await saveUserInputMode(me.id, mode === '' ? null : mode, me.username);
  refresh();
  return {};
}

/** Super Admin: mode khusus untuk satu user ('' = ikut default). */
export async function setUserInputMode(userId: number, mode: string): Promise<{ error?: string }> {
  const me = await requireSuperAdmin();
  if (!Number.isInteger(userId) || userId <= 0) return { error: 'User tidak valid.' };
  if (mode !== '' && !isInputMode(mode)) return { error: 'Mode tidak dikenal.' };
  await saveUserInputMode(userId, mode === '' ? null : mode, me.username);
  refresh();
  return {};
}

/** Super Admin: default mode input untuk semua user (yang tidak diatur khusus). */
export async function setDefaultInputMode(mode: string): Promise<{ error?: string }> {
  const me = await requireSuperAdmin();
  if (!isInputMode(mode)) return { error: 'Mode tidak dikenal.' };
  await saveDefaultInputMode(mode, me.username);
  refresh();
  return {};
}
