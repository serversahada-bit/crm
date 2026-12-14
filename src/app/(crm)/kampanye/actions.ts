'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireAdmin } from '@/lib/auth';
import { getView } from '@/lib/dataset';
import { campaignProgress, campaignStatus, createCampaign, deleteCampaign, findCampaign, loadMembers, resnapshotCampaign, setClosingValid } from '@/lib/kampanye';
import { matchTeamClosing, UnmatchedEntry } from '@/lib/kampanyeMatch';
import { PRODUCT_FILTERS } from '@/lib/normalize';
import { SEGMENTS, SegmentId } from '@/lib/rfm';
import { field, FormState } from '@/lib/userForm';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function readId(fd: FormData): number {
  const id = Number(field(fd, 'id'));
  return Number.isInteger(id) && id > 0 ? id : 0;
}

export async function createCampaignAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireAdmin();
  const nama = field(fd, 'nama');
  const segment = field(fd, 'segmen') as SegmentId;
  const produk = field(fd, 'produk');
  const mulai = field(fd, 'mulai');
  const selesai = field(fd, 'selesai') || null;
  const targetCr = Number(field(fd, 'target_cr').replace(',', '.'));

  if (!nama || nama.length > 150) return { error: 'Nama kampanye wajib diisi (maks. 150 karakter).' };
  if (!SEGMENTS.some((s) => s.id === segment)) return { error: 'Pilih segmen RFM.' };
  if (!PRODUCT_FILTERS.some((p) => p.value === produk)) return { error: 'Pilih produk.' };
  if (!DATE_RE.test(mulai)) return { error: 'Tanggal mulai wajib diisi.' };
  if (selesai && (!DATE_RE.test(selesai) || selesai < mulai)) return { error: 'Tanggal selesai harus sesudah tanggal mulai.' };
  if (!Number.isFinite(targetCr) || targetCr <= 0 || targetCr > 100) return { error: 'Target CR harus antara 0 dan 100%.' };

  const { ds } = await getView(produk);
  const id = await createCampaign(ds, { nama, segment, produk, mulai, selesai, targetCr }, me.username);
  redirect(`/kampanye/${id}`);
}

/** Ambil ulang daftar customer dari data terbaru, hanya selama kampanye belum dimulai. */
export async function resnapshotAction(fd: FormData) {
  await requireAdmin();
  const campaign = await findCampaign(readId(fd));
  if (!campaign) return;
  const { ds } = await getView(campaign.produk);
  if (campaignStatus(ds, campaign) !== 'Belum mulai') return;
  await resnapshotCampaign(ds, campaign);
  refresh();
}

/** Tandai closing satu / beberapa customer (field `hp`, boleh berulang) valid, atau batalkan (valid=0). */
export async function validateClosingAction(fd: FormData) {
  const me = await requireAdmin();
  const id = readId(fd);
  const phones = fd.getAll('hp').map(String).filter((p) => /^\d{8,15}$/.test(p));
  if (!id || !phones.length) return;
  await setClosingValid(id, phones, field(fd, 'valid') !== '0', me.username);
  refresh();
}

export type MatchState = { error?: string; ok?: string; unmatched?: UnmatchedEntry[]; more?: number } | undefined;

/** Isian tidak cocok yang dikirim balik ke layar; sisanya hanya dihitung. */
const MAX_UNMATCHED_SHOWN = 300;

/**
 * Cocokkan closing sistem dengan rekap closing tim: tempelan kolom / baris dari sheet tim. No. HP dan kode booking / resi
 * diambil otomatis (lihat kampanyeMatch.ts). Closing yang cocok ditandai valid; isian yang tidak cocok dikembalikan dengan alasannya.
 */
export async function matchClosingAction(_prev: MatchState, fd: FormData): Promise<MatchState> {
  const me = await requireAdmin();
  const campaign = await findCampaign(readId(fd));
  if (!campaign) return { error: 'Kampanye tidak ditemukan.' };

  const { ds } = await getView(campaign.produk);
  const progress = campaignProgress(ds, campaign, await loadMembers(campaign.id));
  const result = await matchTeamClosing(ds, campaign, progress, field(fd, 'data'));
  if (!result.tokens) return { error: 'Tidak ada no. HP, kode booking, atau resi yang terbaca. Tempel kolom / baris dari rekap closing tim.' };

  const matched = new Set(result.matched);
  await setClosingValid(campaign.id, result.matched, true, me.username);
  refresh();
  const notInTeam = progress.members.filter((m) => m.closingDate && !m.validAt && !matched.has(m.phone)).length;
  const { unmatched } = result;
  return {
    ok:
      `${result.tokens} isian terbaca: ${matched.size} customer closing cocok dan ditandai valid.` +
      (unmatched.length ? ` ${unmatched.length} isian tim tidak dihitung closing kampanye ini (alasannya di bawah).` : '') +
      (notInTeam ? ` ${notInTeam} closing sistem belum ada di rekap tim (lihat tab Closing).` : ''),
    unmatched: unmatched.slice(0, MAX_UNMATCHED_SHOWN),
    more: Math.max(0, unmatched.length - MAX_UNMATCHED_SHOWN),
  };
}

export async function deleteCampaignAction(fd: FormData) {
  await requireAdmin();
  await deleteCampaign(readId(fd));
  redirect('/kampanye');
}
