// Simpan yang tahan koneksi putus (dipakai di browser). Pasangannya di server: lib/simpanSekali.ts.

/** Tiket unik untuk satu baris baru; dikirim bersama data supaya kiriman ulang tidak membuat baris dobel. */
export function newSaveToken(): string {
  try {
    return crypto.randomUUID();
  } catch {
    // crypto.randomUUID hanya ada di https / localhost
    const part = () => Math.random().toString(36).slice(2, 12);
    return `${Date.now().toString(36)}-${part()}-${part()}`;
  }
}

/**
 * Jalankan `fn` (panggilan server action). Bila gagal tersambung, otomatis dicoba lagi setelah 1, 3, lalu 6 detik
 * sebelum menyerah. Aman untuk simpan baris: ubah data memang boleh diulang, tambah data memakai tiket (newSaveToken).
 */
export async function withRetry<T>(fn: () => Promise<T>, delays: number[] = [1000, 3000, 6000]): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i >= delays.length) throw err;
      await new Promise((r) => setTimeout(r, delays[i]));
    }
  }
}

export const SAVE_FAILED = 'Koneksi ke server terputus (sudah dicoba ulang otomatis). Tekan F5 untuk cek apakah data sudah masuk sebelum mengisi ulang.';
