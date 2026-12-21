import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Briefcase, CalendarDays, Clock, KeyRound, Power, Table2, UserRound } from 'lucide-react';
import { inputModeFor } from '@/lib/settings';
import { InputModeSettings } from '@/components/InputModeSettings';
import { requireAdmin } from '@/lib/auth';
import { csOptions } from '@/lib/customerQuery';
import { getView } from '@/lib/dataset';
import { canManageUser, ROLE_LABEL, ROLE_TONE } from '@/lib/roles';
import { findUserById } from '@/lib/users';
import { LoadingBlock } from '@/components/ui';
import { EditUserForm, ResetPasswordForm } from '@/components/UserForms';
import { formatDate, initials } from '@/utils/formatters';
import { toggleActive } from '../actions';

export default function KelolaPenggunaPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<LoadingBlock label="Memuat akun..." />}>
      <KelolaPengguna params={params} />
    </Suspense>
  );
}

async function KelolaPengguna({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireAdmin();
  const id = Number((await params).id);
  const user = Number.isInteger(id) && id > 0 ? await findUserById(id) : null;
  if (!user) notFound();
  const csNames = csOptions((await getView('all')).view);
  const isMe = user.id === me.id;
  const canManage = canManageUser(me.role, user.role);
  // Mode input tabel per user hanya diatur Super Admin (mis. sesuai permintaan user tsb).
  const mode = me.role === 'superadmin' ? await inputModeFor(user.id) : null;
  const k = user.karyawan;
  const jabatan = [k.jabatan, k.organisasi && k.posisi ? `${k.organisasi} · ${k.posisi}` : k.organisasi || k.posisi].filter(Boolean).join(' — ');

  return (
    <>
      <Link className="link back" href="/pengguna">
        <ArrowLeft size={15} /> Kembali ke Pengguna
      </Link>

      <section className="card profile-head">
        <span className="user-avatar lg" aria-hidden>
          {initials(user.nama)}
        </span>
        <div className="profile-info">
          <h1>{user.nama}</h1>
          <p className="profile-meta">
            <span>
              <UserRound size={13} /> <span className="mono">{user.username}</span>
              {user.namaCs ? ` · CS ${user.namaCs}` : ''}
            </span>
            {jabatan && (
              <span>
                <Briefcase size={13} /> {jabatan}
              </span>
            )}
            {k.tglMasuk && (
              <span>
                <CalendarDays size={13} /> Masuk {formatDate(k.tglMasuk)}
              </span>
            )}
            <span>
              <Clock size={13} /> Login terakhir {user.lastLogin ? formatDate(user.lastLogin) : 'belum pernah'}
            </span>
          </p>
        </div>
        <div className="badges profile-badges">
          <span className={`pill ${ROLE_TONE[user.role]}`}>{ROLE_LABEL[user.role]}</span>
          {k.statusKerja && <span className="pill tone-info">{k.statusKerja}</span>}
          <span className={`pill tone-${user.aktif ? 'success' : 'danger'}`}>{user.aktif ? 'Aktif' : 'Nonaktif'}</span>
        </div>
      </section>

      {canManage ? (
        <div className="user-edit-grid">
          <section className="card">
            <div className="card-head">
              <div>
                <h3>Data akun & karyawan</h3>
                <p className="muted-small">Nama, peran, nama CS, dan data dari HR.</p>
              </div>
            </div>
            <EditUserForm user={{ id: user.id, nama: user.nama, role: user.role, namaCs: user.namaCs, karyawan: user.karyawan }} csNames={csNames} />
          </section>

          <div className="user-edit-side">
            <section className="card">
              <div className="side-head">
                <KeyRound size={16} />
                <div>
                  <h3>Reset password</h3>
                  <p className="muted-small">Setelah diganti, akun ini harus login ulang dengan password baru.</p>
                </div>
              </div>
              <ResetPasswordForm userId={user.id} />
            </section>

            {mode && (
              <section className="card">
                <div className="side-head">
                  <Table2 size={16} />
                  <div>
                    <h3>Mode input tabel</h3>
                    <p className="muted-small">Khusus Super Admin. Atur sesuai permintaan user ini; user tidak bisa menggantinya sendiri.</p>
                  </div>
                </div>
                <InputModeSettings key={user.id} userId={user.id} userMode={mode.userMode} defaultMode={mode.defaultMode} />
              </section>
            )}

            <section className={`card ${user.aktif ? 'danger-zone' : ''}`}>
              <div className="side-head">
                <Power size={16} />
                <div>
                  <h3>Status akun</h3>
                  <p className="muted-small">
                    {user.aktif ? 'Akun nonaktif tidak bisa login dan langsung keluar dari semua perangkat.' : 'Akun ini sedang nonaktif dan tidak bisa login.'}
                  </p>
                </div>
              </div>
              {isMe ? (
                <p className="muted-small">Anda tidak bisa menonaktifkan akun sendiri.</p>
              ) : (
                <form action={toggleActive}>
                  <input type="hidden" name="id" value={user.id} />
                  <button type="submit" className={`btn-block ${user.aktif ? 'btn-danger' : 'btn-primary-gradient'}`}>
                    {user.aktif ? 'Nonaktifkan akun' : 'Aktifkan kembali'}
                  </button>
                </form>
              )}
            </section>
          </div>
        </div>
      ) : (
        <section className="card">
          <h3>Akun Super Admin</h3>
          <p className="muted-small">Akun ini hanya bisa diubah, direset password-nya, atau dinonaktifkan oleh Super Admin.</p>
        </section>
      )}
    </>
  );
}
