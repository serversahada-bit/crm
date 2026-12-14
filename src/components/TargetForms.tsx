'use client';

import { useActionState, useState } from 'react';
import { Target } from 'lucide-react';
import { saveTeamTargetsAction } from '@/app/(crm)/pertumbuhan-tim/actions';
import { formatNumber } from '@/utils/formatters';
import { FormMessage, SubmitButton } from './AuthForms';
import { Modal } from './Modal';

export interface MemberTarget {
  cs: string;
  label?: string; // nama tampilan, mis. "Target tim (keseluruhan)" untuk baris TIM CRM
  targetAlamat: number | null;
  targetBox: number | null;
  lastBox: number; // capaian box bulan sebelumnya, sebagai acuan
}

/** Tombol "Isi target" satu bulan untuk semua anggota Tim CRM sekaligus; capaian tetap dihitung otomatis dari data order. */
export function TeamTargetButton({
  tahun,
  bulan,
  bulanLabel,
  prevLabel,
  members,
}: {
  tahun: number;
  bulan: number;
  bulanLabel: string;
  prevLabel: string;
  members: MemberTarget[];
}) {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState(0);
  const filled = members.some((m) => m.targetAlamat !== null || m.targetBox !== null);
  return (
    <>
      <button
        type="button"
        className={filled ? 'btn-ghost' : 'btn-primary-gradient'}
        onClick={() => {
          setKey((k) => k + 1);
          setOpen(true);
        }}
      >
        <Target size={15} /> {filled ? `Ubah target ${bulanLabel}` : `Isi target ${bulanLabel}`}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={`Target Tim CRM · ${bulanLabel} ${tahun}`}>
        <TeamTargetForm key={key} tahun={tahun} bulan={bulan} prevLabel={prevLabel} members={members} />
      </Modal>
    </>
  );
}

function TeamTargetForm({ tahun, bulan, prevLabel, members }: { tahun: number; bulan: number; prevLabel: string; members: MemberTarget[] }) {
  const [state, action] = useActionState(saveTeamTargetsAction, undefined);
  return (
    <form action={action} className="auth-form">
      <input type="hidden" name="tahun" value={tahun} />
      <input type="hidden" name="bulan" value={bulan} />
      <input type="hidden" name="n" value={members.length} />
      <div className="table-wrapper">
        <table className="data-table compact target-table">
          <thead>
            <tr>
              <th>CS</th>
              <th className="num">Target alamat</th>
              <th className="num">Target box</th>
              <th className="num">Box {prevLabel}</th>
            </tr>
          </thead>
          <tbody>
            {members.map((m, i) => (
              <tr key={m.cs}>
                <td>
                  <strong>{m.label ?? m.cs}</strong>
                  <input type="hidden" name={`cs_${i}`} value={m.cs} />
                  {(m.targetAlamat !== null || m.targetBox !== null) && <input type="hidden" name={`had_${i}`} value="1" />}
                </td>
                <td className="num">
                  <input className="input-text num" name={`alamat_${i}`} inputMode="numeric" defaultValue={m.targetAlamat ?? ''} placeholder="-" aria-label={`Target alamat ${m.cs}`} />
                </td>
                <td className="num">
                  <input className="input-text num" name={`box_${i}`} inputMode="numeric" defaultValue={m.targetBox ?? ''} placeholder="-" aria-label={`Target box ${m.cs}`} />
                </td>
                <td className="num muted-small">{m.lastBox ? formatNumber(m.lastBox) : '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted-small">
        Capaian alamat & box dihitung otomatis dari order CRM tiap CS; yang diisi di sini hanya targetnya. Target tim boleh dikosongkan (otomatis
        jumlah target per CRM). Kosongkan kolom untuk menghapus target.
      </p>
      <FormMessage state={state} />
      <SubmitButton pending="Menyimpan...">Simpan target</SubmitButton>
    </form>
  );
}
