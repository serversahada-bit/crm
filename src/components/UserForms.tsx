'use client';

import { useActionState, useState } from 'react';
import { UserPlus } from 'lucide-react';
import { createUser, resetPassword, updateUser } from '@/app/(crm)/pengguna/actions';
import { changeOwnPassword } from '@/app/(crm)/akun/actions';
import type { FormState } from '@/lib/userForm';
import type { Role } from '@/lib/users';
import { FormMessage, SubmitButton } from './AuthForms';
import { Modal } from './Modal';

function CsNameField({ csNames, defaultValue }: { csNames: string[]; defaultValue?: string | null }) {
  return (
    <label className="field">
      <span>Nama CS di data transaksi (opsional)</span>
      <input className="input-text" name="nama_cs" list="cs-names" defaultValue={defaultValue ?? ''} placeholder="mis. Sherly" />
      <datalist id="cs-names">
        {csNames.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
    </label>
  );
}

function RoleField({ defaultValue = 'cs' }: { defaultValue?: Role }) {
  if (defaultValue === 'superadmin')
    return (
      <label className="field">
        <span>Peran</span>
        <input className="input-text" value="Super Admin (tetap)" disabled />
      </label>
    );
  return (
    <label className="field">
      <span>Peran</span>
      <select className="dropdown-select" name="role" defaultValue={defaultValue}>
        <option value="cs">CS</option>
        <option value="admin">Admin / SPV (bisa kelola pengguna)</option>
      </select>
    </label>
  );
}

function NewPasswordFields({ label = 'Password' }: { label?: string }) {
  return (
    <>
      <label className="field">
        <span>{label} (min. 8 karakter)</span>
        <input className="input-text" name="password" type="password" autoComplete="new-password" required />
      </label>
      <label className="field">
        <span>Ulangi {label.toLowerCase()}</span>
        <input className="input-text" name="konfirmasi" type="password" autoComplete="new-password" required />
      </label>
    </>
  );
}

function CreateUserForm({ csNames, onCancel, onSaved }: { csNames: string[]; onCancel: () => void; onSaved: (msg: string) => void }) {
  const [state, action] = useActionState(async (prev: FormState, fd: FormData) => {
    const result = await createUser(prev, fd);
    if (result?.ok) onSaved(result.ok);
    return result;
  }, undefined);
  return (
    <form action={action} className="auth-form">
      <p className="muted-small">Isi Nama CS sesuai nama di data transaksi agar nanti bisa difilter per CS.</p>
      <div className="form-row">
        <label className="field">
          <span>Nama lengkap</span>
          <input className="input-text" name="nama" required />
        </label>
        <label className="field">
          <span>Username</span>
          <input className="input-text" name="username" autoComplete="off" placeholder="mis. sherly" required />
        </label>
      </div>
      <div className="form-row">
        <RoleField />
        <CsNameField csNames={csNames} />
      </div>
      <NewPasswordFields />
      <FormMessage state={state} />
      <div className="modal-actions">
        <button type="button" className="btn-ghost" onClick={onCancel}>
          Batal
        </button>
        <SubmitButton pending="Menyimpan...">Tambah pengguna</SubmitButton>
      </div>
    </form>
  );
}

/** Tombol "Tambah Pengguna" di atas tabel; form-nya muncul di popup. */
export function AddUserButton({ csNames }: { csNames: string[] }) {
  const [open, setOpen] = useState(false);
  const [round, setRound] = useState(0); // form baru (kosong) setiap popup dibuka
  const [flash, setFlash] = useState('');
  return (
    <>
      {flash && (
        <span className="form-msg ok" role="status">
          {flash}
        </span>
      )}
      <button
        type="button"
        className="btn-primary-gradient"
        onClick={() => {
          setFlash('');
          setRound((r) => r + 1);
          setOpen(true);
        }}
      >
        <UserPlus size={15} /> Tambah Pengguna
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Tambah Pengguna">
        {open && (
          <CreateUserForm
            key={round}
            csNames={csNames}
            onCancel={() => setOpen(false)}
            onSaved={(msg) => {
              setOpen(false);
              setFlash(msg);
            }}
          />
        )}
      </Modal>
    </>
  );
}

export function EditUserForm({
  user,
  csNames,
}: {
  user: { id: number; nama: string; role: Role; namaCs: string | null };
  csNames: string[];
}) {
  const [state, action] = useActionState(updateUser, undefined);
  return (
    <form action={action} className="auth-form">
      <input type="hidden" name="id" value={user.id} />
      <label className="field">
        <span>Nama lengkap</span>
        <input className="input-text" name="nama" defaultValue={user.nama} required />
      </label>
      <RoleField defaultValue={user.role} />
      <CsNameField csNames={csNames} defaultValue={user.namaCs} />
      <FormMessage state={state} />
      <SubmitButton pending="Menyimpan...">Simpan perubahan</SubmitButton>
    </form>
  );
}

export function ResetPasswordForm({ userId }: { userId: number }) {
  const [state, action] = useActionState(resetPassword, undefined);
  return (
    <form action={action} className="auth-form" key={state?.ok}>
      <input type="hidden" name="id" value={userId} />
      <NewPasswordFields label="Password baru" />
      <FormMessage state={state} />
      <SubmitButton pending="Menyimpan...">Ganti password</SubmitButton>
    </form>
  );
}

export function ChangeOwnPasswordForm() {
  const [state, action] = useActionState(changeOwnPassword, undefined);
  return (
    <form action={action} className="auth-form" key={state?.ok}>
      <label className="field">
        <span>Password saat ini</span>
        <input className="input-text" name="lama" type="password" autoComplete="current-password" required />
      </label>
      <NewPasswordFields label="Password baru" />
      <FormMessage state={state} />
      <SubmitButton pending="Menyimpan...">Ganti password</SubmitButton>
    </form>
  );
}
