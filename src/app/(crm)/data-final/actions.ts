'use server';

import { requireAdmin } from '@/lib/auth';
import { saveFinalNote } from '@/lib/dataFinal';

/** Simpan catatan / evaluasi untuk satu periode laporan (ikut masuk file Word). */
export async function saveFinalNoteAction(key: string, text: string): Promise<{ error?: string }> {
  const me = await requireAdmin();
  if (!/^(M\d{4}-\d{2}-\d{2}|B\d{4}-\d{2}|R\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2})$/.test(key)) return { error: 'Periode tidak valid.' };
  await saveFinalNote(key, text.slice(0, 5000), me.nama || me.username);
  return {};
}
