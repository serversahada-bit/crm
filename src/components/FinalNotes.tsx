'use client';

import { useRef, useState } from 'react';
import { Check, FileDown, Loader2 } from 'lucide-react';
import { saveFinalNoteAction } from '@/app/(crm)/data-final/actions';

/** Catatan / evaluasi untuk CEO (tersimpan otomatis per periode) + tombol download Word. */
export function FinalNotes({ noteKey, initial, savedInfo, downloadHref }: { noteKey: string; initial: string; savedInfo: string; downloadHref: string }) {
  const [text, setText] = useState(initial);
  const [status, setStatus] = useState<'idle' | 'dirty' | 'saving' | 'saved' | 'error'>('idle');
  const saved = useRef(initial);

  async function save(): Promise<boolean> {
    if (text === saved.current) return true;
    setStatus('saving');
    try {
      const res = await saveFinalNoteAction(noteKey, text);
      if (res.error) throw new Error(res.error);
      saved.current = text;
      setStatus('saved');
      return true;
    } catch {
      setStatus('error');
      return false;
    }
  }

  async function download() {
    if (await save()) window.location.href = downloadHref;
  }

  return (
    <section className="card final-notes">
      <div className="final-notes-head">
        <div>
          <h3>Catatan & Evaluasi untuk CEO</h3>
          <p className="muted-small">Ikut masuk file Word, setelah Poin Penting. Tersimpan otomatis per periode{savedInfo ? ` · terakhir ${savedInfo}` : ''}.</p>
        </div>
        <button type="button" className="btn-primary-gradient" onClick={() => void download()} disabled={status === 'saving'}>
          <FileDown size={16} /> Download Word
        </button>
      </div>
      <textarea
        className="input-text"
        rows={5}
        maxLength={5000}
        value={text}
        placeholder={'mis. Omset turun karena stok Gamamilk Plus kosong 3 hari.\nMinggu depan fokus treatment segmen Can\'t Lose Them.'}
        onChange={(e) => {
          setText(e.currentTarget.value);
          setStatus('dirty');
        }}
        onBlur={() => void save()}
      />
      <span className={`sheet-sync ${status === 'error' ? 'is-error' : status === 'saving' || status === 'dirty' ? 'is-saving' : ''}`} role="status">
        {status === 'saving' ? (
          <>
            <Loader2 size={14} className="spin" /> Menyimpan...
          </>
        ) : status === 'error' ? (
          'Gagal menyimpan, coba lagi.'
        ) : status === 'dirty' ? (
          'Belum tersimpan'
        ) : (
          <>
            <Check size={14} /> Tersimpan
          </>
        )}
      </span>
    </section>
  );
}
