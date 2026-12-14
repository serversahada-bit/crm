'use server';

import { refresh } from 'next/cache';
import { requireAdmin } from '@/lib/auth';
import { getDataset } from '@/lib/dataset';
import {
  addTeamMember,
  assignManually,
  distributeNewCustomers,
  listTeam,
  moveCustomers,
  removeTeamMember,
  setMode,
  setTeamMemberActive,
  updateTeamMember,
} from '@/lib/pembagian';
import { isRouteProduct, isWilayah } from '@/lib/pembagianRules';
import { field, FormState } from '@/lib/userForm';

export async function addMember(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const nama = field(fd, 'nama').replace(/\s+/g, ' ');
  if (!nama) return { error: 'Nama CRM wajib diisi.' };
  if (nama.length > 100) return { error: 'Nama terlalu panjang.' };
  if (!(await addTeamMember(nama))) return { error: `"${nama}" sudah ada di tim.` };
  refresh();
  return { ok: `${nama} ditambahkan ke tim CRM.` };
}

export async function toggleMember(fd: FormData) {
  await requireAdmin();
  await setTeamMemberActive(field(fd, 'nama'), field(fd, 'aktif') !== '1');
  refresh();
}

export async function removeMember(fd: FormData) {
  await requireAdmin();
  await removeTeamMember(field(fd, 'nama'));
  refresh();
}

/** Tombol "Bagikan sekarang" / "Bagikan sesuai usulan": jalan juga saat mode manual. */
export async function distributeNow(): Promise<void> {
  await requireAdmin();
  await distributeNewCustomers(await getDataset(), true);
  refresh();
}

export async function setModeAction(fd: FormData) {
  const me = await requireAdmin();
  await setMode(field(fd, 'mode') === 'manual' ? 'manual' : 'otomatis', me.username);
  refresh();
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Porsi jatah harian, jadwal cuti / sakit, dan catatan satu anggota tim. */
export async function updateMemberAction(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const nama = field(fd, 'nama');
  const porsi = Number(field(fd, 'porsi'));
  if (!nama) return { error: 'Anggota tidak ditemukan.' };
  if (!Number.isInteger(porsi) || porsi < 0 || porsi > 5) return { error: 'Porsi harus 0 sampai 5.' };
  const liburMulai = field(fd, 'libur_mulai') || null;
  const liburSampai = field(fd, 'libur_sampai') || null;
  if ((liburMulai && !DATE_RE.test(liburMulai)) || (liburSampai && !DATE_RE.test(liburSampai))) return { error: 'Tanggal cuti tidak valid.' };
  if (liburMulai && !liburSampai) return { error: 'Isi juga tanggal selesai cuti / sakit.' };
  if (liburMulai && liburSampai && liburSampai < liburMulai) return { error: 'Tanggal selesai cuti harus sesudah tanggal mulai.' };
  const wilayah = field(fd, 'wilayah');
  const produk = fd.getAll('produk').map(String).filter(isRouteProduct);
  await updateTeamMember(nama, {
    porsi,
    liburMulai,
    liburSampai,
    catatan: field(fd, 'catatan').slice(0, 150),
    wilayah: isWilayah(wilayah) ? wilayah : 'semua',
    produk,
  });
  refresh();
  return { ok: `Pengaturan ${nama} tersimpan.` };
}

/** Ubah CRM pemegang customer dari halaman detail customer. */
export async function assignCrm(fd: FormData) {
  const me = await requireAdmin();
  const phone = field(fd, 'phone');
  if (!/^(628\d{7,12}|852\d{8})$/.test(phone)) return;
  await assignManually(await getDataset(), phone, field(fd, 'crm'), me.username);
  refresh();
}

/** Pindahkan semua customer seorang CRM (anggota atau riwayat, mis. Sherly_fr) ke anggota tim lain. */
export async function moveCustomersAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireAdmin();
  const from = field(fd, 'from');
  const to = field(fd, 'to');
  if (!from || !to) return { error: 'Pilih CRM tujuan.' };
  if (from === to) return { error: 'CRM tujuan sama dengan asal.' };
  if (!(await listTeam()).some((m) => m.nama === to)) return { error: `${to} bukan anggota tim CRM.` };
  const n = await moveCustomers(await getDataset(), from, to, me.username);
  refresh();
  return { ok: `${n} customer ${from} dipindah ke ${to}.` };
}
