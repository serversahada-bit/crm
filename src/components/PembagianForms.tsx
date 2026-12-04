'use client';

import { useActionState, useState } from 'react';
import { UserPlus } from 'lucide-react';
import { addMember, updateMemberAction } from '@/app/(crm)/pembagian/actions';
import type { TeamMember } from '@/lib/pembagian';
import { FormMessage, SubmitButton } from './AuthForms';
import { Modal } from './Modal';

/** Tombol "Tambah anggota" yang membuka form di popup. */
export function AddMemberButton({ suggestions }: { suggestions: string[] }) {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState(0);
  return (
    <>
      <button
        type="button"
        className="btn-ghost"
        onClick={() => {
          setKey((k) => k + 1);
          setOpen(true);
        }}
      >
        <UserPlus size={15} /> Tambah anggota
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Tambah Anggota Tim CRM">
        <p className="muted-small modal-intro">Pakai nama yang sama dengan Nama CS di akun login agar CRM mudah memfilter customer bagiannya.</p>
        <AddMemberForm key={key} suggestions={suggestions} />
      </Modal>
    </>
  );
}

function AddMemberForm({ suggestions }: { suggestions: string[] }) {
  const [state, action] = useActionState(addMember, undefined);
  return (
    // key berubah setelah sukses agar isian form kosong kembali
    <form action={action} className="auth-form" key={state?.ok}>
      <label className="field">
        <span>Nama CRM</span>
        <input className="input-text" name="nama" list="crm-names" placeholder="mis. Indri" required />
        <datalist id="crm-names">
          {suggestions.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </label>
      <FormMessage state={state} />
      <SubmitButton pending="Menyimpan...">Tambah ke tim</SubmitButton>
    </form>
  );
}

/** Popup pengaturan satu anggota: porsi jatah harian, cuti / sakit, catatan. */
export function MemberSettingsButton({ member }: { member: TeamMember }) {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState(0);
  return (
    <>
      <button
        type="button"
        className="link"
        onClick={() => {
          setKey((k) => k + 1);
          setOpen(true);
        }}
      >
        Atur
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={`Atur ${member.nama}`}>
        <MemberSettingsForm key={key} member={member} />
      </Modal>
    </>
  );
}

function MemberSettingsForm({ member }: { member: TeamMember }) {
  const [state, action] = useActionState(updateMemberAction, undefined);
  return (
    <form action={action} className="auth-form">
      <input type="hidden" name="nama" value={member.nama} />
      <label className="field">
        <span>Porsi jatah harian</span>
        <select className="dropdown-select" name="porsi" defaultValue={String(member.porsi)}>
          <option value="0">×0 · tidak menerima customer baru</option>
          <option value="1">×1 · normal</option>
          <option value="2">×2 · dua kali lipat</option>
          <option value="3">×3</option>
          <option value="4">×4</option>
          <option value="5">×5</option>
        </select>
      </label>
      <p className="muted-small">
        Mis. performa bagus diberi ×2, CRM baru ×1, sedang fokus treatment ×0. Jatah dihitung per hari, jadi setelah cuti tidak ada jatah susulan.
      </p>
      <div className="form-row">
        <label className="field">
          <span>Cuti / sakit mulai</span>
          <input className="input-text" type="date" name="libur_mulai" defaultValue={member.liburMulai ?? ''} />
        </label>
        <label className="field">
          <span>Sampai (inklusif)</span>
          <input className="input-text" type="date" name="libur_sampai" defaultValue={member.liburSampai ?? ''} />
        </label>
      </div>
      <label className="field">
        <span>Catatan</span>
        <input className="input-text" name="catatan" maxLength={150} defaultValue={member.catatan} placeholder="mis. cuti melahirkan, fokus kampanye Can't Lose" />
      </label>
      <p className="muted-small">Kosongkan kedua tanggal untuk menghapus jadwal cuti.</p>
      <FormMessage state={state} />
      <SubmitButton pending="Menyimpan...">Simpan</SubmitButton>
    </form>
  );
}
