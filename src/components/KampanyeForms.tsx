'use client';

import { useActionState, useState } from 'react';
import { ListChecks, Plus } from 'lucide-react';
import { createCampaignAction, matchClosingAction } from '@/app/(crm)/kampanye/actions';
import { PRODUCT_FILTERS } from '@/lib/normalize';
import { FormMessage, SubmitButton } from './AuthForms';
import { Modal } from './Modal';

type CampaignFormProps = {
  segments: { id: string; label: string; count: number }[];
  defaultSegment: string;
  defaultProduct: string;
  defaultMulai: string;
};

/** Tombol "Buat Kampanye" yang membuka form di popup. Setelah berhasil, halaman pindah ke kampanye baru. */
export function CreateCampaignButton(props: CampaignFormProps) {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState(0);
  return (
    <>
      <button
        type="button"
        className="btn-primary-gradient"
        onClick={() => {
          setKey((k) => k + 1); // form kosong lagi setiap dibuka
          setOpen(true);
        }}
      >
        <Plus size={15} /> Buat Kampanye
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Buat Kampanye">
        <p className="muted-small modal-intro">Daftar customer segmen yang dipilih akan dibekukan sebagai target kampanye.</p>
        <CreateCampaignForm key={key} {...props} />
      </Modal>
    </>
  );
}

/** Popup untuk menempel rekap closing tim (no. HP / kode booking) dan mencocokkannya dengan closing sistem. */
export function MatchClosingButton({ campaignId }: { campaignId: number }) {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState(0);
  return (
    <>
      <button
        type="button"
        className="btn-primary-gradient"
        onClick={() => {
          setKey((k) => k + 1);
          setOpen(true);
        }}
      >
        <ListChecks size={15} /> Cocokkan dengan closingan tim
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Cocokkan dengan Closingan Tim">
        <MatchClosingForm key={key} campaignId={campaignId} />
      </Modal>
    </>
  );
}

function MatchClosingForm({ campaignId }: { campaignId: number }) {
  const [state, action] = useActionState(matchClosingAction, undefined);
  return (
    <form action={action} className="auth-form">
      <input type="hidden" name="id" value={campaignId} />
      <p className="muted-small">
        Copy kolom <strong>no. HP</strong> atau <strong>kode booking</strong> dari rekap closing tim (Google Sheet / Excel), lalu tempel di sini.
        Closing yang cocok ditandai <strong>valid</strong> dan pindah ke tab &quot;Closing valid&quot;.
      </p>
      <label className="field">
        <span>No. HP / kode booking closing tim</span>
        <textarea className="input-text" name="data" rows={8} placeholder={'081234567890\n6285712345678\n261102RJBDA01'} required />
      </label>
      <FormMessage state={state} />
      {state?.unmatched && state.unmatched.length > 0 && (
        <div className="match-result">
          <strong>Tidak ditemukan sebagai closing kampanye ini:</strong>
          <div>
            {state.unmatched.map((t) => (
              <code key={t}>{t}</code>
            ))}
          </div>
        </div>
      )}
      <SubmitButton pending="Mencocokkan...">Cocokkan</SubmitButton>
    </form>
  );
}

function CreateCampaignForm({
  segments,
  defaultSegment,
  defaultProduct,
  defaultMulai,
}: CampaignFormProps) {
  const [state, action] = useActionState(createCampaignAction, undefined);
  return (
    <form action={action} className="auth-form">
      <label className="field">
        <span>Nama kampanye</span>
        <input className="input-text" name="nama" placeholder="mis. Treatment Can't Lose Them Nov 2026" required />
      </label>
      <label className="field">
        <span>Segmen target</span>
        <select className="dropdown-select" name="segmen" defaultValue={defaultSegment}>
          {segments.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label} ({s.count.toLocaleString('id-ID')} customer)
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Produk (closing & segmen)</span>
        <select className="dropdown-select" name="produk" defaultValue={defaultProduct}>
          {PRODUCT_FILTERS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
      <div className="form-row">
        <label className="field">
          <span>Mulai</span>
          <input className="input-text" type="date" name="mulai" defaultValue={defaultMulai} required />
        </label>
        <label className="field">
          <span>Selesai (opsional)</span>
          <input className="input-text" type="date" name="selesai" />
        </label>
      </div>
      <label className="field">
        <span>Target CR (%)</span>
        <input className="input-text" name="target_cr" inputMode="decimal" defaultValue="2,5" required />
      </label>
      <p className="muted-small">
        Jumlah customer di samping segmen dihitung untuk produk Gamamilk. Daftar customer dibekukan saat kampanye dibuat, dan bisa
        diambil ulang selama kampanye belum dimulai.
      </p>
      <FormMessage state={state} />
      <SubmitButton pending="Membuat kampanye...">Buat kampanye</SubmitButton>
    </form>
  );
}
