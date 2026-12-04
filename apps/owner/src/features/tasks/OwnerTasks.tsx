import { useEffect, useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where
} from "firebase/firestore";
import { AlertCircle, Check, ClipboardList, Clock3, MessageCircle, Plus, RotateCcw, Shield, UserRound, X } from "lucide-react";
import {
  db,
  errorMessage,
  TASK_FREQUENCIES,
  TASK_FREQUENCY_LABELS,
  type TaskDefinition,
  type TaskFrequency,
  type TaskKind,
  type TaskSubmission,
  type TaskSubmissionStatus
} from "@wawancellcomp/shared";
import { getWhatsAppTaskLink, sendTaskNotificationEmail } from "./taskNotifications";

interface EmployeeOption {
  uid: string;
  name: string;
  email: string;
  whatsapp: string;
}

interface OwnerTasksProps {
  ownerUid: string;
  onOpenOperations: () => void;
}

function readTask(id: string, value: Record<string, unknown>): TaskDefinition | null {
  if (
    typeof value.title !== "string"
    || typeof value.assignedTo !== "string"
    || typeof value.kind !== "string"
    || (value.kind !== "routine" && value.kind !== "adHoc")
  ) return null;
  return {
    id,
    title: value.title,
    description: typeof value.description === "string" ? value.description : "",
    kind: value.kind as TaskKind,
    frequency: typeof value.frequency === "string" && TASK_FREQUENCIES.includes(value.frequency as TaskFrequency)
      ? value.frequency as TaskFrequency
      : null,
    assignedTo: value.assignedTo,
    assignedToName: typeof value.assignedToName === "string" ? value.assignedToName : "",
    active: value.active === true
  };
}

function readSubmission(id: string, value: Record<string, unknown>): TaskSubmission | null {
  if (
    typeof value.taskId !== "string"
    || typeof value.staffUid !== "string"
    || (value.status !== "pending_review" && value.status !== "revision" && value.status !== "completed")
  ) return null;
  return {
    id,
    taskId: value.taskId,
    taskTitle: typeof value.taskTitle === "string" ? value.taskTitle : "Tugas",
    staffUid: value.staffUid,
    staffName: typeof value.staffName === "string" ? value.staffName : "Karyawan",
    cycleKey: typeof value.cycleKey === "string" ? value.cycleKey : "",
    status: value.status as TaskSubmissionStatus,
    proofUrl: typeof value.proofUrl === "string" ? value.proofUrl : "",
    note: typeof value.note === "string" ? value.note : "",
    revisionNote: typeof value.revisionNote === "string" ? value.revisionNote : "",
    submittedAt: value.submittedAt
  };
}

const reviewStatusLabels: Record<TaskSubmissionStatus, string> = {
  pending_review: "Menunggu review",
  revision: "Perlu revisi",
  completed: "Selesai"
};

export function OwnerTasks({ ownerUid, onOpenOperations }: OwnerTasksProps) {
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [tasks, setTasks] = useState<TaskDefinition[]>([]);
  const [reviewQueue, setReviewQueue] = useState<TaskSubmission[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [kind, setKind] = useState<TaskKind>("routine");
  const [frequency, setFrequency] = useState<TaskFrequency>("daily");
  const [assignedTo, setAssignedTo] = useState("");
  const [creating, setCreating] = useState(false);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [revisionNotes, setRevisionNotes] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{ type: "error" | "success"; text: string } | null>(null);

  useEffect(() => {
    if (!db) return;
    return onSnapshot(collection(db, "users"), (snapshot) => {
      const staff = snapshot.docs.flatMap((employeeDoc) => {
        const data = employeeDoc.data();
        if (data.accountType !== "staff") return [];
        return [{
          uid: employeeDoc.id,
          name: typeof data.name === "string" ? data.name : "Karyawan",
          email: typeof data.email === "string" ? data.email : "",
          whatsapp: typeof data.whatsapp === "string" ? data.whatsapp : ""
        }];
      });
      setEmployees(staff.sort((a, b) => a.name.localeCompare(b.name)));
    }, (snapshotError) => setFeedback({ type: "error", text: snapshotError.message }));
  }, []);

  useEffect(() => {
    if (!db) return;
    return onSnapshot(collection(db, "tasks"), (snapshot) => {
      const allTasks = snapshot.docs
        .map((taskDoc) => readTask(taskDoc.id, taskDoc.data()))
        .filter((task): task is TaskDefinition => task !== null && task.active);
      setTasks(allTasks.sort((a, b) => a.title.localeCompare(b.title)));
    }, (snapshotError) => setFeedback({ type: "error", text: snapshotError.message }));
  }, []);

  useEffect(() => {
    if (!db) return;
    const reviewQuery = query(collection(db, "taskSubmissions"), where("status", "==", "pending_review"));
    return onSnapshot(reviewQuery, (snapshot) => {
      const submissions = snapshot.docs
        .map((submissionDoc) => readSubmission(submissionDoc.id, submissionDoc.data()))
        .filter((submission): submission is TaskSubmission => submission !== null);
      setReviewQueue(submissions.sort((a, b) => a.taskTitle.localeCompare(b.taskTitle)));
    }, (snapshotError) => setFeedback({ type: "error", text: snapshotError.message }));
  }, []);

  async function createTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    if (!db) {
      setFeedback({ type: "error", text: "Firebase belum dikonfigurasi. Periksa file .env.local." });
      return;
    }
    const employee = employees.find((item) => item.uid === assignedTo);
    if (!employee) {
      setFeedback({ type: "error", text: "Pilih karyawan yang akan menerima tugas." });
      return;
    }

    setCreating(true);
    try {
      await addDoc(collection(db, "tasks"), {
        title: title.trim(),
        description: description.trim(),
        kind,
        frequency: kind === "routine" ? frequency : null,
        assignedTo: employee.uid,
        assignedToName: employee.name,
        active: true,
        createdAt: serverTimestamp(),
        createdBy: ownerUid
      });
      setTitle("");
      setDescription("");
      setKind("routine");
      setFrequency("daily");
      setAssignedTo("");
      setFeedback({ type: "success", text: `Tugas berhasil diberikan kepada ${employee.name}.` });
      if (kind === "adHoc") {
        try {
          await sendTaskNotificationEmail({
            email: employee.email,
            name: employee.name,
            subject: `Tugas dadakan baru: ${title.trim()}`,
            message: `${description.trim() || "Silakan buka aplikasi staff untuk melihat detail tugas."}`,
            title: title.trim(),
            details: description.trim(),
            notificationType: "adHocTask"
          });
        } catch (notificationError) {
          setFeedback({
            type: "error",
            text: `Tugas berhasil dibuat, tetapi email ke ${employee.email} gagal dikirim. ${errorMessage(notificationError)}`
          });
        }
      }
    } catch (createError) {
      setFeedback({ type: "error", text: `Tugas gagal dibuat. Detail: ${errorMessage(createError)}` });
    } finally {
      setCreating(false);
    }
  }

  async function reviewSubmission(submission: TaskSubmission, status: "completed" | "revision") {
    if (!db) return;
    const revisionNote = revisionNotes[submission.id]?.trim() ?? "";
    if (status === "revision" && !revisionNote) {
      setFeedback({ type: "error", text: "Isi catatan revisi sebelum mengirim tugas kembali ke karyawan." });
      return;
    }
    setReviewingId(submission.id);
    setFeedback(null);
    try {
      await updateDoc(doc(db, "taskSubmissions", submission.id), {
        status,
        revisionNote: status === "revision" ? revisionNote : "",
        reviewedBy: ownerUid,
        reviewedAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      setRevisionNotes((current) => ({ ...current, [submission.id]: "" }));
      if (status === "completed") {
        setFeedback({ type: "success", text: `Tugas "${submission.taskTitle}" disetujui dan ditandai selesai.` });
      } else {
        const employee = employees.find((item) => item.uid === submission.staffUid);
        const message = `Revisi tugas: ${submission.taskTitle}\nCatatan: ${revisionNote}`;
        if (employee?.email) {
          try {
            await sendTaskNotificationEmail({
              email: employee.email,
              name: employee.name,
              subject: `Revisi tugas: ${submission.taskTitle}`,
              message,
              title: submission.taskTitle,
              details: revisionNote,
              notificationType: "revision"
            });
            setFeedback({ type: "success", text: `Catatan revisi tersimpan dan email dikirim ke ${employee.email}.` });
          } catch (notificationError) {
            setFeedback({
              type: "error",
              text: `Revisi sudah tersimpan dan langsung tampil di aplikasi staff, tetapi email gagal dikirim. ${errorMessage(notificationError)}`
            });
          }
        } else {
          setFeedback({ type: "error", text: "Revisi tersimpan, tetapi email tidak dikirim karena email karyawan tidak tersedia." });
        }
      }
    } catch (reviewError) {
      setFeedback({ type: "error", text: `Review gagal disimpan. Detail: ${errorMessage(reviewError)}` });
    } finally {
      setReviewingId(null);
    }
  }

  return (
    <motion.div className="page-stack" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <section className="page-heading">
        <div>
          <div className="eyebrow"><span className="status-dot" /> TUGAS TIM</div>
          <h1>Manajemen tugas<span className="brand-accent">.</span></h1>
          <p className="muted">Jadwalkan pekerjaan, pantau bukti, dan tinjau hasil dari tim.</p>
        </div>
        <div className="inline-actions"><button className="secondary-button" type="button" onClick={onOpenOperations}>Buka operasional</button><span className="count-pill"><Clock3 size={14} /> {reviewQueue.length} menunggu review</span></div>
      </section>

      {feedback && (
        <div className={`feedback-banner ${feedback.type === "error" ? "feedback-error" : "feedback-success"}`} role="status">
          {feedback.type === "success" ? <Check size={17} /> : <AlertCircle size={17} />}
          <span>{feedback.text}</span>
          <button className="feedback-close" aria-label="Tutup pesan" onClick={() => setFeedback(null)}><X size={16} /></button>
        </div>
      )}

      <section className="form-panel glass-panel">
        <div className="form-panel-heading">
          <span className="form-heading-icon"><Plus size={19} /></span>
          <div><h2>Buat tugas baru</h2><p className="muted">Tugas rutin akan muncul kembali sesuai frekuensi yang dipilih.</p></div>
        </div>
        {employees.length === 0 ? (
          <div className="inline-notice"><UserRound size={16} /> Tambahkan akun karyawan sebelum membuat tugas.</div>
        ) : (
          <form onSubmit={(event) => void createTask(event)}>
            <div className="form-grid">
              <div className="form-field form-field-wide">
                <label className="field-label" htmlFor="task-title">Nama tugas</label>
                <input id="task-title" className="text-input" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} placeholder="Contoh: Rapikan area servis" required />
              </div>
              <div className="form-field form-field-wide">
                <label className="field-label" htmlFor="task-description">Instruksi (opsional)</label>
                <textarea id="task-description" className="text-input text-area" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={1000} placeholder="Jelaskan hasil yang diharapkan..." rows={3} />
              </div>
              <div className="form-field">
                <label className="field-label" htmlFor="task-kind">Jenis tugas</label>
                <select id="task-kind" className="text-input select-input" value={kind} onChange={(event) => setKind(event.target.value as TaskKind)}>
                  <option value="routine">Tugas rutin</option>
                  <option value="adHoc">Tugas dadakan</option>
                </select>
              </div>
              {kind === "routine" && (
                <div className="form-field">
                  <label className="field-label" htmlFor="task-frequency">Frekuensi</label>
                  <select id="task-frequency" className="text-input select-input" value={frequency} onChange={(event) => setFrequency(event.target.value as TaskFrequency)}>
                    {TASK_FREQUENCIES.map((value) => <option value={value} key={value}>{TASK_FREQUENCY_LABELS[value]}</option>)}
                  </select>
                </div>
              )}
              <div className="form-field">
                <label className="field-label" htmlFor="task-assignee">Tugaskan kepada</label>
                <select id="task-assignee" className="text-input select-input" value={assignedTo} onChange={(event) => setAssignedTo(event.target.value)} required>
                  <option value="">Pilih karyawan</option>
                  {employees.map((employee) => <option value={employee.uid} key={employee.uid}>{employee.name} · {employee.email}</option>)}
                </select>
              </div>
            </div>
            <div className="form-actions">
              <span className="form-security-note"><Shield size={14} /> Bukti tugas wajib foto dan catatan singkat.</span>
              <button type="submit" className="primary-button" disabled={creating || employees.length === 0}>
                {creating ? <span className="button-spinner" /> : <Plus size={16} />}
                {creating ? "Membuat tugas..." : "Tugaskan"}
              </button>
            </div>
          </form>
        )}
      </section>

      <section className="employee-section">
        <div className="section-title-row">
          <div><h2>Antrean review</h2><p className="muted">Tinjau foto bukti dan catatan yang dikirim karyawan.</p></div>
          <span className="count-pill"><ClipboardList size={14} /> {reviewQueue.length} tugas</span>
        </div>
        {reviewQueue.length === 0 ? (
          <div className="empty-state glass-panel"><div className="empty-icon"><Check size={22} /></div><h3>Antrean review kosong</h3><p className="muted">Tugas yang menunggu persetujuan akan muncul di sini.</p></div>
        ) : (
          <div className="task-review-list">
            {reviewQueue.map((submission) => (
              <article className="review-card glass-panel" key={submission.id}>
                <div className="review-card-header">
                  <div className="review-task-icon"><ClipboardList size={18} /></div>
                  <div className="review-task-title"><h3>{submission.taskTitle}</h3><span>{submission.staffName} · {submission.cycleKey}</span></div>
                  <span className="task-status status-review">{reviewStatusLabels[submission.status]}</span>
                </div>
                {submission.proofUrl && (
                  <a className="proof-image-link" href={submission.proofUrl} target="_blank" rel="noreferrer">
                    <img className="proof-image" src={submission.proofUrl} alt={`Bukti tugas ${submission.taskTitle}`} loading="lazy" />
                    <span>Lihat foto bukti ↗</span>
                  </a>
                )}
                <div className="review-note"><strong>Catatan karyawan</strong><p>{submission.note || "Tidak ada catatan."}</p></div>
                <div className="review-actions">
                  <label className="revision-note-field">
                    <span className="field-label">Catatan revisi (jika diperlukan)</span>
                    <input
                      className="text-input"
                      value={revisionNotes[submission.id] ?? ""}
                      onChange={(event) => setRevisionNotes((current) => ({ ...current, [submission.id]: event.target.value }))}
                      maxLength={500}
                      placeholder="Jelaskan perbaikan yang perlu dilakukan"
                    />
                  </label>
                  <div className="review-buttons">
                    <button className="secondary-button revision-button" type="button" disabled={reviewingId === submission.id} onClick={() => void reviewSubmission(submission, "revision")}>
                      {reviewingId === submission.id ? <span className="button-spinner" /> : <RotateCcw size={15} />} Revisi
                    </button>
                    <button className="primary-button" type="button" disabled={reviewingId === submission.id} onClick={() => void reviewSubmission(submission, "completed")}>
                      {reviewingId === submission.id ? <span className="button-spinner" /> : <Check size={16} />} Setujui
                    </button>
                    {(() => {
                      const employee = employees.find((item) => item.uid === submission.staffUid);
                      const revisionNote = revisionNotes[submission.id]?.trim() ?? "";
                      const link = employee && revisionNote
                        ? getWhatsAppTaskLink(employee.whatsapp, `Revisi tugas: ${submission.taskTitle}\nCatatan: ${revisionNote}`)
                        : null;
                      return link ? <a className="secondary-button compact-button" href={link} target="_blank" rel="noreferrer"><MessageCircle size={15} /> Kirim ke WA</a> : null;
                    })()}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="employee-section">
        <div className="section-title-row"><div><h2>Tugas aktif</h2><p className="muted">Tugas rutin dan dadakan yang telah ditugaskan.</p></div></div>
        {tasks.length === 0 ? (
          <div className="empty-state glass-panel"><div className="empty-icon"><ClipboardList size={22} /></div><h3>Belum ada tugas aktif</h3><p className="muted">Buat tugas pertama untuk anggota tim Anda.</p></div>
        ) : (
          <div className="owner-task-list">
            {tasks.map((task) => (
              <article className="owner-task-row glass-panel" key={task.id}>
                <div className="quick-icon"><ClipboardList size={18} /></div>
                <div className="owner-task-copy"><strong>{task.title}</strong><span>{task.assignedToName || "Karyawan"} · {task.kind === "routine" && task.frequency ? TASK_FREQUENCY_LABELS[task.frequency] : "Tugas dadakan"}</span></div>
                <span className={`task-type-pill ${task.kind === "routine" ? "routine-pill" : "adhoc-pill"}`}>{task.kind === "routine" ? "RUTIN" : "DADAKAN"}</span>
                {task.kind === "adHoc" && (() => {
                  const employee = employees.find((item) => item.uid === task.assignedTo);
                  const link = employee
                    ? getWhatsAppTaskLink(employee.whatsapp, `Tugas dadakan: ${task.title}\n${task.description || ""}`)
                    : null;
                  return link ? <a className="secondary-button compact-button" href={link} target="_blank" rel="noreferrer"><MessageCircle size={15} /> Kirim ke WA</a> : <span className="muted">No. WA belum diatur</span>;
                })()}
              </article>
            ))}
          </div>
        )}
      </section>
    </motion.div>
  );
}
