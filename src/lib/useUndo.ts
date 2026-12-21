// Ctrl+Z (batal) dan Ctrl+Y / Ctrl+Shift+Z (ulangi) ala Excel untuk tabel isian.
// Tiap tabel mencatat perubahan lewat `record` (dari fungsi edit-nya) dan memberi `apply` untuk mengembalikan nilai
// sebuah baris (lalu menyimpan / menghapus baris baru yang jadi kosong lagi).
// - Mengetik di satu sel = satu langkah (digabung sampai pindah sel).
// - Tempel banyak sel sekaligus = satu langkah.
// - Berlaku saat fokus ada di tabel ini, atau tidak sedang di kolom isian lain dan tabel ini yang terakhir diubah.
'use client';

import { useEffect, useRef, type RefObject } from 'react';

type Vals = Record<string, unknown>;
interface Change {
  row: string;
  before: Vals;
  after: Vals;
}

/** Kolom status baris, bukan isian: tidak dicatat. */
const META = new Set(['key', 'id', 'state', 'error', 'note', 'base', 'by', 'at']);
const LIMIT = 100;
const eq = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Tabel yang terakhir diubah (untuk Ctrl+Z saat fokus tidak di tabel mana pun). */
let lastGrid: symbol | null = null;

export function useUndo(root: RefObject<HTMLElement | null>, apply: (row: string, values: Vals) => void) {
  const undoStack = useRef<Change[][]>([]);
  const redoStack = useRef<Change[][]>([]);
  const applying = useRef(false);
  const openSig = useRef<string | null>(null); // langkah ketik yang masih boleh digabung
  const group = useRef<Change[] | null>(null); // langkah yang sedang dikumpulkan dalam satu tick (tempel)
  const self = useRef<symbol>(Symbol('grid'));
  const applyRef = useRef(apply);
  useEffect(() => {
    applyRef.current = apply;
  });

  useEffect(() => {
    const step = (from: Change[][], to: Change[][], field: 'before' | 'after') => {
      const entry = from.pop();
      if (!entry) return;
      applying.current = true;
      try {
        for (const c of field === 'before' ? [...entry].reverse() : entry) applyRef.current(c.row, c[field]);
      } finally {
        applying.current = false;
      }
      to.push(entry);
      openSig.current = null;
      lastGrid = self.current;
    };
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      const isUndo = k === 'z' && !e.shiftKey;
      const isRedo = k === 'y' || (k === 'z' && e.shiftKey);
      if (!isUndo && !isRedo) return;
      if (document.querySelector('dialog[open]')) return; // popup terbuka: biarkan bawaan browser
      const act = document.activeElement as HTMLElement | null;
      const inside = !!act && !!root.current?.contains(act);
      if (!inside) {
        const editing = !!act && (act.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(act.tagName));
        if (editing || lastGrid !== self.current) return;
      }
      e.preventDefault();
      if (isUndo) step(undoStack.current, redoStack.current, 'before');
      else step(redoStack.current, undoStack.current, 'after');
    };
    // Pindah sel = langkah ketik baru.
    const onFocus = (e: FocusEvent) => {
      if (root.current?.contains(e.target as Node)) openSig.current = null;
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('focusin', onFocus);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('focusin', onFocus);
    };
  }, [root]);

  /** Catat perubahan satu baris (nilai sebelum & sesudah; kolom status diabaikan). */
  function record(row: string, beforeObj: object, afterObj: object) {
    if (applying.current) return;
    const before = beforeObj as Vals;
    const after = afterObj as Vals;
    const keys = Object.keys(after).filter((k) => !META.has(k) && !eq(before[k], after[k]));
    if (!keys.length) return;
    const pick = (v: Vals) => Object.fromEntries(keys.map((k) => [k, v[k]]));
    const change: Change = { row, before: pick(before), after: pick(after) };
    lastGrid = self.current;
    redoStack.current = [];
    if (group.current) {
      group.current.push(change);
      return;
    }
    // Langkah ketik digabung per sel yang sedang aktif (isian otomatis kolom lain ikut langkah yang sama).
    const cell = (document.activeElement as HTMLElement | null)?.closest?.('td');
    const sig = `${row}|${cell ? cell.cellIndex : [...keys].sort().join(',')}`;
    const top = undoStack.current[undoStack.current.length - 1];
    if (openSig.current === sig && top?.length === 1 && top[0].row === row) {
      // masih mengetik di sel yang sama: nilai awal tetap, nilai akhir diperbarui
      for (const k of keys) {
        if (!(k in top[0].before)) top[0].before[k] = change.before[k];
        top[0].after[k] = change.after[k];
      }
      return;
    }
    const entry = [change];
    undoStack.current.push(entry);
    if (undoStack.current.length > LIMIT) undoStack.current.shift();
    openSig.current = sig;
    group.current = entry;
    queueMicrotask(() => {
      group.current = null;
    });
  }

  return { record };
}
