'use server';

import { refresh } from 'next/cache';
import { requireAdmin } from '@/lib/auth';
import { deletePertumbuhan, updatePertumbuhan, upsertPertumbuhan } from '@/lib/pertumbuhan';
import { bulanLabel, parsePertumbuhanSheet, PertumbuhanInput } from '@/lib/pertumbuhanForm';
import { parseNumber } from '@/lib/performaBlastForm';
import { field, FormState } from '@/lib/userForm';

// Sementara semua user yang login boleh menambah, mengubah, dan menghapus; pembatasan per role menyusul.

const intField = (fd: FormData, name: string) => {
  const n = parseNumber(field(fd, name));
  return n === null ? null : Math.min(Math.round(n), 10_000_000);
};
const decField = (fd: FormData, name: string) => {
  const n = parseNumber(field(fd, name));
  return n === null ? null : Math.min(Math.round(n * 100) / 100, 99_999);
};

function readTahun(fd: FormData): number | null {
  const tahun = Number(field(fd, 'tahun'));
  return Number.isInteger(tahun) && tahun >= 2020 && tahun <= 2100 ? tahun : null;
}

export async function savePertumbuhan(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireAdmin();
  const tahun = readTahun(fd);
  if (!tahun) return { error: 'Tahun tidak valid.' };
  const bulan = Number(field(fd, 'bulan'));
  if (!Number.isInteger(bulan) || bulan < 1 || bulan > 12) return { error: 'Pilih bulan.' };
  const cs = field(fd, 'cs').replace(/\s+/g, ' ').toUpperCase().slice(0, 100);
  if (!cs) return { error: 'Nama CS wajib diisi.' };
  const input: PertumbuhanInput = {
    tahun,
    bulan,
    cs,
    targetAlamat: intField(fd, 'target_alamat'),
    targetBox: intField(fd, 'target_box'),
    capaianAlamat: intField(fd, 'capaian_alamat'),
    capaianBox: intField(fd, 'capaian_box'),
    crRo0: decField(fd, 'cr_ro0'),
    crRo1: decField(fd, 'cr_ro1'),
    upselling: decField(fd, 'upselling'),
    catatan: field(fd, 'catatan').replace(/\s+/g, ' ').slice(0, 300),
  };
  const what = `${cs} ${bulanLabel(bulan)} ${tahun}`;
  const id = Number(field(fd, 'id'));
  if (Number.isInteger(id) && id > 0) {
    const result = await updatePertumbuhan(id, input, me.username);
    if (result === 'duplikat') return { error: `Data ${what} sudah ada. Edit baris tersebut di tabel.` };
    if (result === 'hilang') return { error: 'Data ini sudah dihapus. Tutup popup lalu tambah ulang.' };
  } else await upsertPertumbuhan([input], me.username);
  refresh();
  return { ok: `Data ${what} tersimpan.` };
}

export async function deletePertumbuhanAction(fd: FormData) {
  await requireAdmin();
  const id = Number(field(fd, 'id'));
  if (!Number.isInteger(id) || id <= 0) return;
  await deletePertumbuhan(id);
  refresh();
}

export async function importPertumbuhanSheet(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireAdmin();
  const tahun = readTahun(fd);
  if (!tahun) return { error: 'Isi tahun data yang ditempel.' };
  const cs = field(fd, 'cs').replace(/\s+/g, ' ').toUpperCase().slice(0, 100);
  if (!cs) return { error: 'Isi nama CS pemilik tab yang ditempel.' };
  const rows = parsePertumbuhanSheet(field(fd, 'data'), cs, tahun);
  if (!rows.length) return { error: 'Tidak ada baris bulan yang terbaca. Copy kolom Bulan sampai Up Selling dari tab CS, lalu tempel di sini.' };
  await upsertPertumbuhan(rows, me.username);
  refresh();
  return { ok: `${rows.length} bulan milik ${cs} tahun ${tahun} diimpor.` };
}

/** Target bulanan satu CS (alamat & box). Capaian dihitung otomatis dari data order, jadi tidak disimpan. */
/**
 * Simpan target satu bulan untuk semua anggota Tim CRM sekaligus (form "Isi target"). Baris kosong dilewati, kecuali
 * sebelumnya punya target (had_i): targetnya dihapus (diisi kosong).
 */
export async function saveTeamTargetsAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireAdmin();
  const tahun = readTahun(fd);
  if (!tahun) return { error: 'Tahun tidak valid.' };
  const bulan = Number(field(fd, 'bulan'));
  if (!Number.isInteger(bulan) || bulan < 1 || bulan > 12) return { error: 'Pilih bulan.' };
  const n = Math.min(Number(field(fd, 'n')) || 0, 50);
  const rows: PertumbuhanInput[] = [];
  for (let i = 0; i < n; i++) {
    const cs = field(fd, `cs_${i}`).replace(/\s+/g, ' ').toUpperCase().slice(0, 100);
    const targetAlamat = intField(fd, `alamat_${i}`);
    const targetBox = intField(fd, `box_${i}`);
    if (!cs || (targetAlamat === null && targetBox === null && field(fd, `had_${i}`) !== '1')) continue;
    rows.push({ tahun, bulan, cs, targetAlamat, targetBox, capaianAlamat: null, capaianBox: null, crRo0: null, crRo1: null, upselling: null, catatan: '' });
  }
  if (!rows.length) return { error: 'Isi target alamat atau target box minimal untuk satu CS.' };
  await upsertPertumbuhan(rows, me.username);
  refresh();
  return { ok: `Target ${bulanLabel(bulan)} ${tahun} tersimpan untuk ${rows.map((r) => r.cs).join(', ')}.` };
}

/** Simpan target satu CS (satu baris tabel target). Kosong = target dihapus; capaian tetap dihitung otomatis. */
export async function saveTeamTargetRow(tahun: number, bulan: number, csRaw: string, alamat: string, box: string): Promise<{ error?: string }> {
  const me = await requireAdmin();
  if (!Number.isInteger(tahun) || tahun < 2020 || tahun > 2100) return { error: 'Tahun tidak valid.' };
  if (!Number.isInteger(bulan) || bulan < 1 || bulan > 12) return { error: 'Bulan tidak valid.' };
  const cs = csRaw.replace(/\s+/g, ' ').toUpperCase().slice(0, 100);
  if (!cs) return { error: 'CS tidak valid.' };
  const fd = new FormData();
  fd.set('alamat', alamat);
  fd.set('box', box);
  const row: PertumbuhanInput = {
    tahun,
    bulan,
    cs,
    targetAlamat: intField(fd, 'alamat'),
    targetBox: intField(fd, 'box'),
    capaianAlamat: null,
    capaianBox: null,
    crRo0: null,
    crRo1: null,
    upselling: null,
    catatan: '',
  };
  await upsertPertumbuhan([row], me.username);
  refresh();
  return {};
}
