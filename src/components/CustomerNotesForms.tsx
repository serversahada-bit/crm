'use client';

import { useRef } from 'react';
import { useFormStatus } from 'react-dom';
import { Trash2 } from 'lucide-react';
import { addNoteAction, deleteNoteAction } from '@/app/(crm)/customers/[phone]/actions';

function SaveButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn-primary-gradient" disabled={pending}>
      {pending ? 'Menyimpan...' : 'Simpan catatan'}
    </button>
  );
}

/** Tulis catatan baru langsung di halaman (tanpa popup). Ctrl/Cmd + Enter = simpan. Isian kosong lagi setelah tersimpan. */
export function NoteForm({ phone, maxLength }: { phone: string; maxLength: number }) {
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <form ref={formRef} action={addNoteAction} className="note-form">
      <input type="hidden" name="phone" value={phone} />
      <textarea
        name="isi"
        className="input-text"
        rows={2}
        maxLength={maxLength}
        required
        placeholder="Tulis catatan untuk customer ini, mis. minta dikirim tiap awal bulan / suka promo bundling..."
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            formRef.current?.requestSubmit();
          }
        }}
      />
      <div className="note-form-foot">
        <span className="muted-small">Ctrl + Enter untuk simpan</span>
        <SaveButton />
      </div>
    </form>
  );
}

export function DeleteNoteButton({ id }: { id: number }) {
  return (
    <form
      action={deleteNoteAction}
      onSubmit={(e) => {
        if (!confirm('Hapus catatan ini?')) e.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={id} />
      <button type="submit" className="icon-btn" title="Hapus catatan" aria-label="Hapus catatan">
        <Trash2 size={14} />
      </button>
    </form>
  );
}
