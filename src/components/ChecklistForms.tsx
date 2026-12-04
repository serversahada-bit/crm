'use client';

import { useActionState, useOptimistic, useState, useTransition } from 'react';
import { ListChecks, Settings2, Trash2 } from 'lucide-react';
import { addTaskAction, removeTaskAction, toggleTaskAction } from '@/app/(crm)/aktivitas/actions';
import type { DailyTask } from '@/lib/checklist';
import { formatDate, formatNumber } from '@/utils/formatters';
import { FormMessage, SubmitButton } from './AuthForms';
import { Modal } from './Modal';

export interface SheetTask {
  id: number;
  tugas: string;
  khusus: boolean; // tugas khusus orang ini (bukan tugas semua orang)
  at: string | null; // waktu dicentang, null = belum
  by: string;
}

export interface PersonSheet {
  nama: string;
  tasks: SheetTask[];
}

const jam = (at: string) => at.slice(11, 16).replace(':', '.');

/**
 * Lembar kerja harian: kiri daftar orang + progres, kanan daftar tugas orang terpilih yang tinggal dicentang.
 * CS hanya bisa mencentang lembarnya sendiri; admin bisa semua dan mengatur tugas rutin.
 */
export function ChecklistBoard({
  tanggal,
  sheets,
  initial,
  isAdmin,
  myName,
  tasks,
  names,
}: {
  tanggal: string;
  sheets: PersonSheet[];
  initial: string;
  isAdmin: boolean;
  myName: string;
  tasks: DailyTask[];
  names: string[];
}) {
  const [selected, setSelected] = useState(initial);
  const [manageOpen, setManageOpen] = useState(false);
  const sheet = sheets.find((s) => s.nama === selected) ?? sheets[0];
  const canEdit = (nama: string) => isAdmin || nama === myName;

  return (
    <section className="card checklist-card">
      <div className="card-head">
        <div>
          <h3>Lembar Kerja Harian · {formatDate(tanggal)}</h3>
          <p>Tugas rutin tiap orang, tinggal dicentang kalau sudah dikerjakan. Jam centang tercatat otomatis.</p>
        </div>
        {isAdmin && (
          <button type="button" className="btn-ghost" onClick={() => setManageOpen(true)}>
            <Settings2 size={15} /> Atur tugas rutin
          </button>
        )}
      </div>

      {sheets.length === 0 || !sheet ? (
        <div className="empty">
          {isAdmin ? (
            <>
              Belum ada tugas rutin. Klik <strong>Atur tugas rutin</strong> untuk membuat daftar tugas harian tim.
            </>
          ) : (
            'Belum ada tugas rutin untuk Anda. Minta SPV / admin mengisi daftar tugas harian.'
          )}
        </div>
      ) : (
        <div className="checklist-layout">
          <ul className="checklist-people">
            {sheets.map((s) => {
              const done = s.tasks.filter((t) => t.at).length;
              const pct = s.tasks.length ? done / s.tasks.length : 0;
              return (
                <li key={s.nama}>
                  <button type="button" className={s.nama === sheet.nama ? 'active' : undefined} onClick={() => setSelected(s.nama)}>
                    <span className="checklist-person">
                      {s.nama}
                      {s.nama === myName && <small> (Anda)</small>}
                    </span>
                    <span className="checklist-count">
                      {done}/{s.tasks.length}
                    </span>
                    <span className={`cr-track${pct === 1 ? ' done' : ''}`}>
                      <span style={{ width: `${pct * 100}%` }} />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <PersonChecklist key={`${sheet.nama}|${tanggal}`} tanggal={tanggal} sheet={sheet} editable={canEdit(sheet.nama)} />
        </div>
      )}

      {isAdmin && (
        <Modal open={manageOpen} onClose={() => setManageOpen(false)} title="Atur Tugas Rutin Harian">
          <TaskManager tasks={tasks} names={names} />
        </Modal>
      )}
    </section>
  );
}

function PersonChecklist({ tanggal, sheet, editable }: { tanggal: string; sheet: PersonSheet; editable: boolean }) {
  const [, startTransition] = useTransition();
  // Centang langsung terlihat; server menyimpan di belakang lalu halaman diperbarui.
  const [tasks, setOptimistic] = useOptimistic(sheet.tasks, (list: SheetTask[], change: { id: number; done: boolean }) =>
    list.map((t) => (t.id === change.id ? { ...t, at: change.done ? new Date().toISOString().replace('T', ' ') : null } : t)),
  );
  const done = tasks.filter((t) => t.at).length;

  const toggle = (t: SheetTask) => {
    const fd = new FormData();
    fd.set('tanggal', tanggal);
    fd.set('tugas', String(t.id));
    fd.set('nama', sheet.nama);
    fd.set('done', t.at ? '0' : '1');
    startTransition(async () => {
      setOptimistic({ id: t.id, done: !t.at });
      await toggleTaskAction(fd);
    });
  };

  return (
    <div className="checklist-sheet">
      <div className="checklist-sheet-head">
        <strong>{sheet.nama}</strong>
        <span className={`pill tone-${done === tasks.length ? 'success' : done ? 'warning' : ''}`}>
          {done === tasks.length ? 'Semua selesai' : `${formatNumber(done)} dari ${formatNumber(tasks.length)} selesai`}
        </span>
      </div>
      {!editable && <p className="muted-small">Hanya {sheet.nama} atau admin yang bisa mencentang lembar ini.</p>}
      <ul className="checklist-items">
        {tasks.map((t) => (
          <li key={t.id} className={t.at ? 'done' : undefined}>
            <label>
              <input type="checkbox" checked={!!t.at} disabled={!editable} onChange={() => toggle(t)} />
              <span className="checklist-text">
                {t.tugas}
                {t.khusus && <span className="pill tone-info">khusus</span>}
              </span>
              {t.at && (
                <span className="checklist-time">
                  ✓ {jam(t.at)}
                  {t.by && ` · ${t.by}`}
                </span>
              )}
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}

function TaskManager({ tasks, names }: { tasks: DailyTask[]; names: string[] }) {
  const [state, action] = useActionState(addTaskAction, undefined);
  const groups = [...new Set(tasks.map((t) => t.nama))].sort((a, b) => (a === '' ? -1 : b === '' ? 1 : a.localeCompare(b)));
  return (
    <div className="task-manager">
      <form action={action} className="auth-form" key={state?.ok}>
        <div className="form-row">
          <label className="field">
            <span>Untuk</span>
            <input className="input-text" name="nama" list="task-names" placeholder="Kosongkan = semua orang" />
            <datalist id="task-names">
              {names.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
          </label>
          <label className="field">
            <span>Tugas</span>
            <input className="input-text" name="tugas" placeholder="mis. Blast RO 1 sesuai jadwal" required />
          </label>
        </div>
        <FormMessage state={state} />
        <SubmitButton pending="Menyimpan...">Tambah tugas</SubmitButton>
      </form>

      {groups.length === 0 ? (
        <p className="muted-small">Belum ada tugas rutin.</p>
      ) : (
        groups.map((g) => (
          <div key={g || 'semua'} className="task-group">
            <h4>
              <ListChecks size={14} /> {g || 'Semua orang'}
            </h4>
            <ul>
              {tasks
                .filter((t) => t.nama === g)
                .map((t) => (
                  <li key={t.id}>
                    <span>{t.tugas}</span>
                    <form action={removeTaskAction}>
                      <input type="hidden" name="id" value={t.id} />
                      <button type="submit" className="icon-link" title="Hapus tugas" aria-label={`Hapus tugas ${t.tugas}`}>
                        <Trash2 size={14} />
                      </button>
                    </form>
                  </li>
                ))}
            </ul>
          </div>
        ))
      )}
      <p className="muted-small">Tugas yang dihapus tidak muncul lagi di lembar kerja. Catatan centangnya tetap tersimpan di database.</p>
    </div>
  );
}
