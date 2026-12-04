'use client';

import { useActionState, useState } from 'react';
import { Target } from 'lucide-react';
import { saveTargetAction } from '@/app/(crm)/pertumbuhan-tim/actions';
import { FormMessage, SubmitButton } from './AuthForms';
import { Modal } from './Modal';

/** Tombol "Atur target" satu CS satu bulan; capaian tetap dihitung otomatis dari data order. */
export function TargetButton({
  tahun,
  bulan,
  bulanLabel,
  cs,
  targetAlamat,
  targetBox,
  compact = false,
}: {
  tahun: number;
  bulan: number;
  bulanLabel: string;
  cs: string;
  targetAlamat: number | null;
  targetBox: number | null;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState(0);
  return (
    <>
      <button
        type="button"
        className={compact ? 'link' : 'btn-ghost'}
        onClick={() => {
          setKey((k) => k + 1);
          setOpen(true);
        }}
      >
        {!compact && <Target size={15} />} {targetBox || targetAlamat ? 'Ubah target' : 'Atur target'}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={`Target ${cs} · ${bulanLabel} ${tahun}`}>
        <TargetForm key={key} tahun={tahun} bulan={bulan} cs={cs} targetAlamat={targetAlamat} targetBox={targetBox} />
      </Modal>
    </>
  );
}

function TargetForm({ tahun, bulan, cs, targetAlamat, targetBox }: { tahun: number; bulan: number; cs: string; targetAlamat: number | null; targetBox: number | null }) {
  const [state, action] = useActionState(saveTargetAction, undefined);
  return (
    <form action={action} className="auth-form">
      <input type="hidden" name="tahun" value={tahun} />
      <input type="hidden" name="bulan" value={bulan} />
      <input type="hidden" name="cs" value={cs} />
      <div className="form-row">
        <label className="field">
          <span>Target alamat (closing)</span>
          <input className="input-text" name="target_alamat" inputMode="numeric" defaultValue={targetAlamat ?? ''} placeholder="mis. 400" />
        </label>
        <label className="field">
          <span>Target box</span>
          <input className="input-text" name="target_box" inputMode="numeric" defaultValue={targetBox ?? ''} placeholder="mis. 1.500" />
        </label>
      </div>
      <p className="muted-small">Capaian alamat & box dihitung otomatis dari order CRM yang ditangani {cs}; yang diisi di sini hanya targetnya.</p>
      <FormMessage state={state} />
      <SubmitButton pending="Menyimpan...">Simpan target</SubmitButton>
    </form>
  );
}
