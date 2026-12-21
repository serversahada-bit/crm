import { Suspense } from 'react';
import Link from 'next/link';
import { Pencil } from 'lucide-react';
import { requireAdmin } from '@/lib/auth';
import { csOptions } from '@/lib/customerQuery';
import { getView } from '@/lib/dataset';
import { listUsers } from '@/lib/users';
import { inputModeFor, userInputModes } from '@/lib/settings';
import { LoadingBlock, PageHeader } from '@/components/ui';
import { AddUserButton } from '@/components/UserForms';
import { formatDate, initials } from '@/utils/formatters';
import { ROLE_LABEL, ROLE_TONE } from '@/lib/roles';

/** Batas "login 7 hari terakhir" dalam format waktu database ("YYYY-MM-DD HH:MM:SS"). */
function sevenDaysAgo(): string {
  return new Date(Date.now() + 7 * 3600_000 - 7 * 86_400_000).toISOString().slice(0, 19).replace('T', ' '); // WIB
}

export default function PenggunaPage() {
  return (
    <>
      <PageHeader title="Pengguna" description="Karyawan Tim CRM dan akun login-nya: data karyawan (NIP, jabatan, status, tanggal masuk), peran, reset password, dan nonaktifkan akun." />
      <Suspense fallback={<LoadingBlock label="Memuat akun..." />}>
        <UserList />
      </Suspense>
    </>
  );
}

async function UserList() {
  const me = await requireAdmin();
  const users = await listUsers();
  // Mode input tabel tiap user (hanya ditampilkan ke Super Admin, yang mengaturnya).
  const [modes, defMode] = me.role === 'superadmin' ? await Promise.all([userInputModes(), inputModeFor(0).then((m) => m.defaultMode)]) : [null, null];
  const modeLabel = (id: number) => (modes && defMode ? `${(modes.get(id) ?? defMode) === 'excel' ? 'Excel' : 'Form'}${modes.has(id) ? '' : ' (default)'}` : '');
  const weekAgo = sevenDaysAgo();
  const csNames = csOptions((await getView('all')).view);

  return (
    <section className="table-card">
      <div className="table-toolbar">
        <span>
          <strong>{users.length}</strong> akun · {users.filter((u) => u.aktif).length} aktif
        </span>
        <div className="toolbar-actions">
          <AddUserButton csNames={csNames} />
        </div>
      </div>
      <div className="table-wrapper">
        <table className="data-table compact user-table">
          <thead>
            <tr>
              <th>Karyawan</th>
              <th>NIP</th>
              <th>Organisasi / Posisi</th>
              <th>Jabatan / Pangkat</th>
              <th>Status</th>
              <th>Tanggal masuk</th>
              <th>Akun CRM</th>
              <th aria-label="Aksi" />
            </tr>
          </thead>
          <tbody>
            {users.map((u) => {
              const k = u.karyawan;
              const recent = !!u.lastLogin && u.lastLogin >= weekAgo;
              return (
                <tr key={u.id} className={u.aktif ? undefined : 'row-muted'}>
                  <td>
                    <div className="user-cell">
                      <span className="user-avatar" aria-hidden>
                        {initials(u.nama)}
                        <i className={recent ? 'on' : undefined} title={recent ? 'Login dalam 7 hari terakhir' : 'Belum login 7 hari terakhir'} />
                      </span>
                      <span>
                        <strong>{u.nama}</strong>
                        {u.id === me.id && <span className="muted-small"> (Anda)</span>}
                        <small>{k.email || '-'}</small>
                      </span>
                    </div>
                  </td>
                  <td className="mono-num">{k.nip || <span className="muted-small">-</span>}</td>
                  <td>
                    {k.organisasi || <span className="muted-small">-</span>}
                    {k.posisi && <small className="sub">{k.posisi}</small>}
                  </td>
                  <td>
                    {k.jabatan || <span className="muted-small">-</span>}
                    {k.pangkat && <small className="sub">{k.pangkat}</small>}
                  </td>
                  <td>{k.statusKerja ? <span className="pill tone-info">{k.statusKerja}</span> : <span className="muted-small">-</span>}</td>
                  <td className="nowrap">{k.tglMasuk || <span className="muted-small">-</span>}</td>
                  <td>
                    <span className={`pill ${ROLE_TONE[u.role]}`}>{ROLE_LABEL[u.role]}</span>
                    {!u.aktif && <span className="pill tone-danger">Nonaktif</span>}
                    <small className="sub mono">
                      {u.username}
                      {u.namaCs ? ` · CS ${u.namaCs}` : ''}
                    </small>
                    <small className="sub">Login: {u.lastLogin ? formatDate(u.lastLogin) : 'belum pernah'}</small>
                    {modes && <small className="sub">Mode input: {modeLabel(u.id)}</small>}
                  </td>
                  <td className="nowrap">
                    <Link className="icon-link" href={`/pengguna/${u.id}`} title="Ubah / kelola akun" aria-label={`Kelola ${u.nama}`}>
                      <Pencil size={16} />
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
