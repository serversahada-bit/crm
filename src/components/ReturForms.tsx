'use client';

import { useActionState, useState } from 'react';
import { Link2 } from 'lucide-react';
import { addSourceAction } from '@/app/(crm)/retur/actions';
import { FormMessage, SubmitButton } from './AuthForms';
import { Modal } from './Modal';

/** Tombol "Tambah link sheet retur" (admin) yang membuka form di popup. */
export function AddReturSourceButton() {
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
        <Link2 size={15} /> Tambah link sheet retur
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Tambah Sheet Retur Admin / FF">
        <AddReturSourceForm key={key} />
      </Modal>
    </>
  );
}

function AddReturSourceForm() {
  const [state, action] = useActionState(addSourceAction, undefined);
  return (
    <form action={action} className="auth-form">
      <p className="muted-small">
        Buka sheet retur bulanan dari admin / FF (mis. &quot;Retur Oktober 2026&quot;), pilih tab yang berisi kolom <strong>NOMOR RESI</strong>{' '}
        (mis. &quot;Retur wh madiun&quot;), lalu copy link dari address bar dan tempel di sini. Sheet harus dibagikan{' '}
        <strong>&quot;Siapa saja yang memiliki link&quot; (Viewer)</strong>. Setelah itu CRM membaca ulang sheet ini otomatis setiap data dimuat
        ulang, jadi update dari admin langsung ikut masuk.
      </p>
      <label className="field">
        <span>Nama sumber</span>
        <input className="input-text" name="label" placeholder="mis. Retur Oktober 2026 - WH Madiun" required maxLength={100} />
      </label>
      <label className="field">
        <span>Link Google Sheet</span>
        <input className="input-text" name="url" type="url" placeholder="https://docs.google.com/spreadsheets/d/.../edit#gid=0" required />
      </label>
      <FormMessage state={state} />
      <SubmitButton pending="Membaca sheet...">Simpan & baca sheet</SubmitButton>
    </form>
  );
}
