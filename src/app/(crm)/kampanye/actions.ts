'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireAdmin } from '@/lib/auth';
import { getView } from '@/lib/dataset';
import { campaignProgress, campaignStatus, createCampaign, deleteCampaign, findCampaign, loadMembers, resnapshotCampaign, setClosingValid } from '@/lib/kampanye';
import { normalizePhone, PRODUCT_FILTERS } from '@/lib/normalize';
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

export type MatchState = { error?: string; ok?: string; unmatched?: string[] } | undefined;

/**
 * Cocokkan closing sistem dengan rekap closing tim: daftar no. HP / kode booking (dipisah baris, koma, spasi, atau tab).
 * Closing yang cocok ditandai valid; isian tim yang tidak ditemukan sebagai closing kampanye dikembalikan untuk dicek.
 */
export async function matchClosingAction(_prev: MatchState, fd: FormData): Promise<MatchState> {
  const me = await requireAdmin();
  const campaign = await findCampaign(readId(fd));
  if (!campaign) return { error: 'Kampanye tidak ditemukan.' };
  const tokens = [...new Set(field(fd, 'data').split(/[\s,;]+/).map((t) => t.trim()).filter((t) => t.length >= 5))];
  if (!tokens.length) return { error: 'Tempel daftar no. HP atau kode booking closing dari rekap tim.' };

  const { ds } = await getView(campaign.produk);
  const closed = campaignProgress(ds, campaign, await loadMembers(campaign.id)).members.filter((m) => m.closingDate);
  const byPhone = new Map(closed.map((m) => [m.phone, m]));
  const byBooking = new Map(closed.flatMap((m) => m.closingOrders.map((o) => [o.id.toUpperCase(), m] as const)));

  const matched = new Set<string>();
  const unmatched: string[] = [];
  for (const t of tokens) {
    const m = byPhone.get(normalizePhone(t) ?? '') ?? byBooking.get(t.toUpperCase());
    if (m) matched.add(m.phone);
    else unmatched.push(t);
  }
  await setClosingValid(campaign.id, [...matched], true, me.username);
  refresh();
  const notInTeam = closed.filter((m) => !matched.has(m.phone) && !m.validAt).length;
  return {
    ok:
      `${matched.size} closing cocok dan ditandai valid.` +
      (unmatched.length ? ` ${unmatched.length} isian tim tidak ditemukan sebagai closing kampanye ini (lihat daftar di bawah).` : '') +
      (notInTeam ? ` ${notInTeam} closing sistem belum ada di rekap tim.` : ''),
    unmatched: unmatched.slice(0, 100),
  };
}

export async function deleteCampaignAction(fd: FormData) {
  await requireAdmin();
  await deleteCampaign(readId(fd));
  redirect('/kampanye');
}
