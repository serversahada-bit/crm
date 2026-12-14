'use client';

import { useActionState, useOptimistic, useState, useTransition } from 'react';
import { ListChecks, Pencil, Settings2, Trash2, Users } from 'lucide-react';
import { removeTaskAction, saveTaskAction, toggleTaskAction } from '@/app/(crm)/aktivitas/actions';
import type { DailyTask, Periode } from '@/lib/checklist';
import type { FormState } from '@/lib/userForm';
import { formatNumber } from '@/utils/formatters';
import { FormMessage, SubmitButton } from './AuthForms';
import { Modal } from './Modal';

// Sama dengan PERIODES di lib/checklist.ts (file itu memakai database, jadi tidak diimpor ke komponen klien).
const PERIODES: { value: Periode; label: string; hint: string }[] = [
  { value: 'harian', label: 'Harian', hint: 'dicentang setiap hari' },
  { value: 'pekanan', label: 'Pekanan', hint: 'cukup sekali dalam seminggu (Senin-Minggu)' },
  { value: 'bulanan', label: 'Bulanan', hint: 'cukup sekali dalam sebulan' },
];

export interface SheetTask {
  id: number;
  tugas: string;
  periode: Periode;
  khusus: boolean; // tugas untuk orang tertentu (bukan semua orang)
  at: string | null; // waktu dicentang, null = belum
  by: string;
}

export interface PersonSheet {
  nama: string;
  tasks: SheetTask[];
}

const jam = (at: string) => at.slice(11, 16).replace(':', '.');
/** "2026-12-08 09:15:00" -> "8/12 09.15" (tugas pekanan / bulanan dicentang di hari lain). */
const tanggalJam = (at: string) => `${Number(at.slice(8, 10))}/${Number(at.slice(5, 7))} ${jam(at)}`;
const untukLabel = (t: DailyTask) => (t.untuk.length ? t.untuk.join(', ') : 'Semua orang');

/**
 * Lembar kerja: kiri daftar orang + progres, kanan tugas harian / pekanan / bulanan orang terpilih yang tinggal dicentang.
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
  crmNames,
  periodLabels,
}: {
  tanggal: string;
  sheets: PersonSheet[];
  initial: string;
  isAdmin: boolean;
  myName: string;
  tasks: DailyTask[];
  names: string[];
  crmNames: string[];
  periodLabels: Record<Periode, string>;
}) {
  const [selected, setSelected] = useState(initial);
  const [manageOpen, setManageOpen] = useState(false);
  const sheet = sheets.find((s) => s.nama === selected) ?? sheets[0];
  const canEdit = (nama: string) => isAdmin || nama === myName;

  return (
    <section className="card checklist-card">
      <div className="card-head">
        <div>
          <h3>Lembar Kerja · {periodLabels.harian}</h3>
          <p>
            Tugas rutin tiap orang, tinggal dicentang kalau sudah dikerjakan. Tugas pekanan cukup sekali seminggu, tugas bulanan sekali
            sebulan. Jam centang tercatat otomatis.
          </p>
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
              Belum ada tugas rutin. Klik <strong>Atur tugas rutin</strong> untuk membuat daftar tugas tim.
            </>
          ) : (
            'Belum ada tugas rutin untuk Anda. Minta SPV / admin mengisi daftar tugas.'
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
          <PersonChecklist
            key={`${sheet.nama}|${tanggal}`}
            tanggal={tanggal}
            sheet={sheet}
            editable={canEdit(sheet.nama)}
            periodLabels={periodLabels}
          />
        </div>
      )}

      {isAdmin && (
        <Modal open={manageOpen} onClose={() => setManageOpen(false)} title="Atur Tugas Rutin">
          <TaskManager tasks={tasks} names={names} crmNames={crmNames} />
        </Modal>
      )}
    </section>
  );
}

function PersonChecklist({
  tanggal,
  sheet,
  editable,
  periodLabels,
}: {
  tanggal: string;
  sheet: PersonSheet;
  editable: boolean;
  periodLabels: Record<Periode, string>;
}) {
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
      {PERIODES.map((p) => {
        const group = tasks.filter((t) => t.periode === p.value);
        if (!group.length) return null;
        return (
          <div key={p.value} className="checklist-group">
            <h4>
              {p.label} <span>· {periodLabels[p.value]}</span>
              <span className="checklist-count">
                {group.filter((t) => t.at).length}/{group.length}
              </span>
            </h4>
            <ul className="checklist-items">
              {group.map((t) => (
                <li key={t.id} className={t.at ? 'done' : undefined}>
                  <label>
                    <input type="checkbox" checked={!!t.at} disabled={!editable} onChange={() => toggle(t)} />
                    <span className="checklist-text">
                      {t.tugas}
                      {t.khusus && <span className="pill tone-info">khusus</span>}
                    </span>
                    {t.at && (
                      <span className="checklist-time">
                        ✓ {p.value === 'harian' ? jam(t.at) : tanggalJam(t.at)}
                        {t.by && ` · ${t.by}`}
                      </span>
                    )}
                  </label>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

function TaskManager({ tasks, names, crmNames }: { tasks: DailyTask[]; names: string[]; crmNames: string[] }) {
  const [editing, setEditing] = useState<DailyTask | null>(null);
  const [state, action] = useActionState(async (prev: FormState, fd: FormData) => {
    const res = await saveTaskAction(prev, fd);
    if (res?.ok) setEditing(null);
    return res;
  }, undefined);

  return (
    <div className="task-manager">
      <TaskForm
        key={`${editing?.id ?? 'baru'}|${state?.ok ?? ''}`}
        task={editing}
        names={names}
        crmNames={crmNames}
        action={action}
        onCancel={() => setEditing(null)}
      />
      <FormMessage state={state} />

      {tasks.length === 0 ? (
        <p className="muted-small">Belum ada tugas rutin.</p>
      ) : (
        PERIODES.map((p) => {
          const group = tasks.filter((t) => t.periode === p.value);
          if (!group.length) return null;
          return (
            <div key={p.value} className="task-group">
              <h4>
                <ListChecks size={14} /> {p.label} <span className="muted-small">· {p.hint}</span>
              </h4>
              <ul>
                {group.map((t) => (
                  <li key={t.id} className={editing?.id === t.id ? 'editing' : undefined}>
                    <span>
                      {t.tugas}
                      <span className="task-who">
                        <Users size={12} /> {untukLabel(t)}
                      </span>
                    </span>
                    <span className="task-actions">
                      <button type="button" className="icon-link" title="Ubah tugas" aria-label={`Ubah tugas ${t.tugas}`} onClick={() => setEditing(t)}>
                        <Pencil size={14} />
                      </button>
                      <form action={removeTaskAction}>
                        <input type="hidden" name="id" value={t.id} />
                        <button type="submit" className="icon-link" title="Hapus tugas" aria-label={`Hapus tugas ${t.tugas}`}>
                          <Trash2 size={14} />
                        </button>
                      </form>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })
      )}
      <p className="muted-small">Tugas yang dihapus tidak muncul lagi di lembar kerja. Catatan centangnya tetap tersimpan di database.</p>
    </div>
  );
}

/** Form tambah / ubah tugas: untuk semua orang atau beberapa orang yang dicentang, periode harian / pekanan / bulanan. */
function TaskForm({
  task,
  names,
  crmNames,
  action,
  onCancel,
}: {
  task: DailyTask | null;
  names: string[];
  crmNames: string[];
  action: (fd: FormData) => void;
  onCancel: () => void;
}) {
  const [mode, setMode] = useState<'semua' | 'pilih'>(task?.untuk.length ? 'pilih' : 'semua');
  const [picked, setPicked] = useState<Set<string>>(new Set(task?.untuk ?? []));
  const options = [...new Set([...names, ...(task?.untuk ?? [])])].sort();
  const toggle = (n: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(n)) next.delete(n);
      else next.add(n);
      return next;
    });

  return (
    <form action={action} className="auth-form task-form">
      {task && <input type="hidden" name="id" value={task.id} />}
      <input type="hidden" name="mode" value={mode} />
      {task && (
        <div className="task-form-title">
          <strong>Ubah tugas</strong>
          <button type="button" className="link" onClick={onCancel}>
            Batal, tambah tugas baru
          </button>
        </div>
      )}
      <div className="form-row">
        <label className="field">
          <span>Tugas</span>
          <input className="input-text" name="tugas" defaultValue={task?.tugas ?? ''} placeholder="mis. Blast RO 1 sesuai jadwal" required maxLength={300} />
        </label>
        <label className="field">
          <span>Periode</span>
          <select className="input-text" name="periode" defaultValue={task?.periode ?? 'harian'}>
            {PERIODES.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label} ({p.hint})
              </option>
            ))}
          </select>
        </label>
      </div>

      <fieldset className="task-untuk">
        <legend>Untuk</legend>
        <div className="radio-row">
          <label>
            <input type="radio" checked={mode === 'semua'} onChange={() => setMode('semua')} /> Semua orang
          </label>
          <label>
            <input type="radio" checked={mode === 'pilih'} onChange={() => setMode('pilih')} /> Orang tertentu
          </label>
        </div>
        {mode === 'pilih' && (
          <>
            <div className="task-names">
              {options.map((n) => (
                <label key={n} className={picked.has(n) ? 'on' : undefined}>
                  <input type="checkbox" name="untuk" value={n} checked={picked.has(n)} onChange={() => toggle(n)} /> {n}
                </label>
              ))}
            </div>
            <div className="task-names-tools">
              {crmNames.length > 0 && (
                <button type="button" className="btn-ghost btn-sm" onClick={() => setPicked((prev) => new Set([...prev, ...crmNames]))}>
                  <Users size={13} /> Pilih Tim CRM ({crmNames.length})
                </button>
              )}
              {picked.size > 0 && (
                <button type="button" className="link" onClick={() => setPicked(new Set())}>
                  Kosongkan pilihan
                </button>
              )}
            </div>
            <label className="field">
              <span>Nama lain yang belum ada di daftar</span>
              <input className="input-text" name="untuk_lain" placeholder="mis. MIDA, RINA (pisahkan dengan koma)" />
            </label>
          </>
        )}
      </fieldset>

      <SubmitButton pending="Menyimpan...">{task ? 'Simpan perubahan' : 'Tambah tugas'}</SubmitButton>
    </form>
  );
}
