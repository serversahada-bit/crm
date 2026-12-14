'use server';

import { refresh } from 'next/cache';
import { requireAdmin, requireUser } from '@/lib/auth';
import { reloadDataset } from '@/lib/dataset';
import { saveFu } from '@/lib/returFu';
import { isFuStatus } from '@/lib/returFuForm';
import { addSource, deleteSource, syncSourceById, syncSources } from '@/lib/returSheet';
import { field, FormState } from '@/lib/userForm';

const clean = (s: string, max: number) => s.replace(/\s+/g, ' ').trim().slice(0, max);

/** Muat ulang data customer setelah data retur berubah; gagal muat ulang tidak membatalkan aksi. */
async function reloadAfterSync() {
  try {
    await reloadDataset();
  } catch (err) {
    console.error('[crm] Muat ulang data setelah sinkron retur gagal:', err);
  }
}

/** Tambah link sheet retur admin / FF, langsung dibaca sekali agar admin tahu link-nya bisa dipakai. */
export async function addSourceAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireAdmin();
  const url = field(fd, 'url').trim();
  const label = clean(field(fd, 'label'), 100);
  if (!label) return { error: 'Nama sumber wajib diisi, mis. Retur Oktober 2026.' };
  const added = await addSource(url, label, me.username);
  if ('error' in added) return { error: added.error };
  const src = await syncSourceById(added.id);
  if (!src || src.error) {
    refresh();
    return { error: `Link disimpan, tapi belum bisa dibaca: ${src?.error ?? 'tidak diketahui'}` };
  }
  await reloadAfterSync();
  refresh();
  return { ok: `${src.resiCount.toLocaleString('id-ID')} resi retur terbaca dari "${src.label}". Data retur sudah diperbarui.` };
}

export async function deleteSourceAction(fd: FormData) {
  await requireAdmin();
  const id = Number(field(fd, 'id'));
  if (!Number.isInteger(id) || id <= 0) return;
  await deleteSource(id);
  await reloadAfterSync();
  refresh();
}

/** Baca ulang semua sheet retur sekarang (tanpa menunggu jadwal muat ulang). */
export async function syncNowAction() {
  await requireAdmin();
  await syncSources(true);
  await reloadAfterSync();
  refresh();
}

/** Catat hasil follow-up CS untuk satu order retur. Semua user yang login boleh mengisi. */
export async function saveFuAction(fd: FormData) {
  const me = await requireUser();
  const kode = field(fd, 'kode').trim();
  if (!kode || kode.length > 40) return;
  const raw = field(fd, 'status');
  const status = isFuStatus(raw) ? raw : '';
  if (raw && !status) return;
  const hp = field(fd, 'hp').replace(/\D/g, '').slice(0, 20);
  await saveFu(kode, hp, status, clean(field(fd, 'catatan'), 300), me.username);
  refresh();
}
