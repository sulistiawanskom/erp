import { useEffect, useMemo, useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import { createPortal } from "react-dom";
import {
  Timestamp,
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  writeBatch
} from "firebase/firestore";
import { AlertCircle, Check, ClipboardList, Clock3, FileDown, Mail, MessageCircle, Plus, RotateCcw, Shield, UserRound, X } from "lucide-react";
import {
  db,
  errorMessage,
  TASK_FREQUENCIES,
  TASK_FREQUENCY_LABELS,
  TASK_PRIORITY_LABELS,
  appendAuditEventToBatch,
  readTaskDueDate,
  getTaskJobDeskColorIndex,
  TaskCalendar,
  type TaskPriority,
  type TaskCalendarMode,
  type TaskCalendarSelection,
  type TaskDefinition,
  type TaskFrequency,
  type TaskKind,
  type TaskSubmission,
  type TaskSubmissionStatus,
  useLanguage
} from "@wawancellcomp/shared";
import {
  createTaskEmailDraft,
  downloadTaskPdf,
  getWhatsAppTaskLink,
  type TaskEmailDetails
} from "./taskNotifications";

interface EmployeeOption {
  uid: string;
  name: string;
  email: string;
  whatsapp: string;
  role: string;
}

interface OwnerTasksProps {
  ownerUid: string;
  onOpenOperations: () => void;
}

function toDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function toTimeInputValue(date: Date): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function formatTaskDeadline(date: Date | null): string {
  if (!date) return "Tenggat belum diatur";
  const dateText = `${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}/${date.getFullYear()}`;
  const timeText = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" }).format(date);
  return `${dateText} ${timeText}`;
}

function readTask(id: string, value: Record<string, unknown>): TaskDefinition | null {
  if (
    typeof value.title !== "string"
    || typeof value.assignedTo !== "string"
    || typeof value.kind !== "string"
    || (value.kind !== "routine" && value.kind !== "adHoc" && value.kind !== "meeting")
  ) return null;
  const kind = value.kind as TaskKind;
  const frequency = typeof value.frequency === "string" && TASK_FREQUENCIES.includes(value.frequency as TaskFrequency)
    ? value.frequency as TaskFrequency
    : null;
  if (kind === "routine" && !frequency) return null;
  return {
    id,
    title: value.title,
    description: typeof value.description === "string" ? value.description : "",
    kind,
    frequency,
    dueAt: readTaskDueDate(value.dueAt),
    priority: value.priority === "high" || value.priority === "low" ? value.priority : "medium",
    assignedTo: value.assignedTo,
    assignedToName: typeof value.assignedToName === "string" ? value.assignedToName : "",
    assignedToRole: typeof value.assignedToRole === "string" ? value.assignedToRole : "",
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

function makeTaskEmailDetails(
  task: TaskDefinition,
  employee: EmployeeOption | undefined,
  revisionNote?: string,
  dueAt?: Date
): TaskEmailDetails {
  return {
    employeeEmail: employee?.email ?? "",
    employeeName: employee?.name || task.assignedToName || "Karyawan",
    title: task.title,
    description: task.description,
    kind: task.kind,
    frequency: task.frequency,
    role: task.assignedToRole || employee?.role || "",
    priority: task.priority,
    dueAt: dueAt ?? task.dueAt,
    revisionNote
  };
}

export function OwnerTasks({ ownerUid, onOpenOperations }: OwnerTasksProps) {
  const { t } = useLanguage();
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [tasks, setTasks] = useState<TaskDefinition[]>([]);
  const [submissions, setSubmissions] = useState<TaskSubmission[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [kind, setKind] = useState<TaskKind>("routine");
  const [frequency, setFrequency] = useState<TaskFrequency>("daily");
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const initialDueAt = useMemo(() => new Date(Date.now() + 60 * 60 * 1000), []);
  const [dueDate, setDueDate] = useState(() => toDateInputValue(initialDueAt));
  const [dueTime, setDueTime] = useState(() => toTimeInputValue(initialDueAt));
  const [assignedTo, setAssignedTo] = useState("");
  const [creating, setCreating] = useState(false);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [revisionNotes, setRevisionNotes] = useState<Record<string, string>>({});
  const [emailAction, setEmailAction] = useState<TaskEmailDetails | null>(null);
  const [feedback, setFeedback] = useState<{ type: "error" | "success"; text: string } | null>(null);
  const [taskDisplayMode, setTaskDisplayMode] = useState<"list" | TaskCalendarMode>("list");
  const [selectedCalendarTask, setSelectedCalendarTask] = useState<TaskCalendarSelection | null>(null);
  const reviewQueue = useMemo(
    () => submissions
      .filter((submission) => submission.status === "pending_review")
      .sort((a, b) => a.taskTitle.localeCompare(b.taskTitle)),
    [submissions]
  );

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
          whatsapp: typeof data.whatsapp === "string" ? data.whatsapp : "",
          role: typeof data.role === "string" ? data.role : ""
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
    return onSnapshot(collection(db, "taskSubmissions"), (snapshot) => {
      const currentSubmissions = snapshot.docs
        .map((submissionDoc) => readSubmission(submissionDoc.id, submissionDoc.data()))
        .filter((submission): submission is TaskSubmission => submission !== null);
      setSubmissions(currentSubmissions);
    }, (snapshotError) => setFeedback({ type: "error", text: snapshotError.message }));
  }, []);

  async function handleDownloadTaskPdf(details: TaskEmailDetails) {
    try {
      await downloadTaskPdf(details);
    } catch (downloadError) {
      setFeedback({ type: "error", text: `PDF gagal dibuat. ${errorMessage(downloadError)}` });
    }
  }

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
    const deadline = new Date(`${dueDate}T${dueTime}`);
    if (Number.isNaN(deadline.getTime())) {
      setFeedback({ type: "error", text: "Tanggal dan waktu tenggat tidak valid." });
      return;
    }
    const emailDetails: TaskEmailDetails = {
      employeeEmail: employee.email,
      employeeName: employee.name,
      title: title.trim(),
      description: description.trim(),
      kind,
      frequency: kind === "routine" ? frequency : null,
      role: employee.role,
      priority,
      dueAt: deadline
    };

    setEmailAction(null);
    setCreating(true);
    try {
      const taskRef = doc(collection(db, "tasks"));
      const batch = writeBatch(db);
      batch.set(taskRef, {
        title: title.trim(),
        description: description.trim(),
        kind,
        frequency: kind === "routine" ? frequency : null,
        dueAt: Timestamp.fromDate(deadline),
        priority,
        assignedTo: employee.uid,
        assignedToName: employee.name,
        assignedToRole: employee.role,
        active: true,
        createdAt: serverTimestamp(),
        createdBy: ownerUid
      });
      appendAuditEventToBatch(batch, db, {
        actorUid: ownerUid,
        action: "created",
        entity: "task",
        entityId: taskRef.id
      });
      await batch.commit();
      setEmailAction(emailDetails);
      setTitle("");
      setDescription("");
      setKind("routine");
      setFrequency("daily");
      setPriority("medium");
      const nextDueAt = new Date(Date.now() + 60 * 60 * 1000);
      setDueDate(toDateInputValue(nextDueAt));
      setDueTime(toTimeInputValue(nextDueAt));
      setAssignedTo("");
      setFeedback({ type: "success", text: `Tugas berhasil diberikan kepada ${employee.name}.` });
    } catch (createError) {
      const code = typeof createError === "object" && createError !== null && "code" in createError
        ? String(createError.code)
        : "";
      const detail = code === "permission-denied"
        ? `${errorMessage(createError)} Pastikan Firestore Rules terbaru sudah dipublikasikan dan mengizinkan jenis tugas "${kind}".`
        : errorMessage(createError);
      setFeedback({ type: "error", text: `Tugas gagal dibuat. Detail: ${detail}` });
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
      const batch = writeBatch(db);
      batch.update(doc(db, "taskSubmissions", submission.id), {
        status,
        revisionNote: status === "revision" ? revisionNote : "",
        reviewedBy: ownerUid,
        reviewedAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      appendAuditEventToBatch(batch, db, {
        actorUid: ownerUid,
        action: "reviewed",
        entity: "taskSubmission",
        entityId: submission.id
      });
      await batch.commit();
      setRevisionNotes((current) => ({ ...current, [submission.id]: "" }));
      setSelectedCalendarTask((current) => current?.submission?.id === submission.id ? null : current);
      if (status === "completed") {
        setEmailAction(null);
        setFeedback({ type: "success", text: `Tugas "${submission.taskTitle}" disetujui dan ditandai selesai.` });
      } else {
        const employee = employees.find((item) => item.uid === submission.staffUid);
        const task = tasks.find((item) => item.id === submission.taskId);
        setEmailAction({
          employeeEmail: employee?.email ?? "",
          employeeName: employee?.name ?? submission.staffName,
          title: submission.taskTitle,
          description: task?.description ?? "",
          kind: task?.kind ?? null,
          frequency: task?.frequency ?? null,
          role: task?.assignedToRole ?? employee?.role ?? "",
          priority: task?.priority ?? "medium",
          dueAt: task?.dueAt ?? null,
          revisionNote
        });
        setFeedback({ type: "success", text: `Catatan revisi tersimpan dan langsung tampil di aplikasi staff${employee?.email ? ` untuk ${employee.email}` : ""}. Buka draft Zoho Mail jika ingin mengirimnya melalui email.` });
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
          <div className="eyebrow"><span className="status-dot" /> {t("TUGAS TIM")}</div>
          <h1>{t("Manajemen tugas")}<span className="brand-accent">.</span></h1>
          <p className="muted">{t("Jadwalkan pekerjaan, pantau bukti, dan tinjau hasil dari tim.")}</p>
        </div>
        <div className="inline-actions"><button className="secondary-button" type="button" onClick={onOpenOperations}>{t("Buka operasional")}</button><span className="count-pill"><Clock3 size={14} /> {reviewQueue.length} {t("menunggu review")}</span></div>
      </section>

      {feedback && (
        <div className={`feedback-banner ${feedback.type === "error" ? "feedback-error" : "feedback-success"}`} role="status">
          {feedback.type === "success" ? <Check size={17} /> : <AlertCircle size={17} />}
          <span>{feedback.text}</span>
          <button className="feedback-close" aria-label="Tutup pesan" onClick={() => setFeedback(null)}><X size={16} /></button>
        </div>
      )}

      {emailAction && (
        <section className="task-email-actions glass-panel" aria-label={t("Tindakan email tugas")}>
          <div>
            <strong>{emailAction.revisionNote ? t("Draft revisi siap") : t("Rincian tugas siap")}</strong>
            <p className="muted">{t("Unduh PDF untuk dilampirkan, lalu buka draft Zoho Mail yang sudah terisi.")}</p>
          </div>
          <div className="inline-actions">
            <button type="button" className="secondary-button compact-button" onClick={() => void handleDownloadTaskPdf(emailAction)}>
              <FileDown size={15} /> {t("Unduh PDF")}
            </button>
            <a className="primary-button compact-button" href={createTaskEmailDraft(emailAction).url} target="_blank" rel="noreferrer">
              <Mail size={15} /> {t("Buka Zoho Mail")}
            </a>
            <button type="button" className="icon-button" aria-label={t("Tutup tindakan email")} onClick={() => setEmailAction(null)}><X size={15} /></button>
          </div>
        </section>
      )}

      <section className="form-panel glass-panel">
        <div className="form-panel-heading">
          <span className="form-heading-icon"><Plus size={19} /></span>
          <div><h2>{t("Buat tugas baru")}</h2><p className="muted">{t("Tugas rutin akan muncul kembali sesuai frekuensi yang dipilih.")}</p></div>
        </div>
        {employees.length === 0 ? (
          <div className="inline-notice"><UserRound size={16} /> {t("Tambahkan akun karyawan sebelum membuat tugas.")}</div>
        ) : (
          <form onSubmit={(event) => void createTask(event)}>
            <div className="form-grid">
              <div className="form-field form-field-wide">
                <label className="field-label" htmlFor="task-title">{t("Nama tugas")}</label>
                <input id="task-title" className="text-input" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} placeholder="Contoh: Rapikan area servis" required />
              </div>
              <div className="form-field form-field-wide">
                <label className="field-label" htmlFor="task-description">{t("Instruksi (opsional)")}</label>
                <textarea id="task-description" className="text-input text-area" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={1000} placeholder="Jelaskan hasil yang diharapkan..." rows={3} />
              </div>
              <div className="form-field">
                <label className="field-label" htmlFor="task-kind">{t("Jenis tugas")}</label>
                <select id="task-kind" className="text-input select-input" value={kind} onChange={(event) => setKind(event.target.value as TaskKind)}>
                  <option value="routine">{t("Tugas rutin")}</option>
                  <option value="adHoc">{t("Tugas Langsung")}</option>
                  <option value="meeting">{t("Rapat")}</option>
                </select>
              </div>
              {kind === "routine" && (
                <div className="form-field">
                  <label className="field-label" htmlFor="task-frequency">{t("Frekuensi")}</label>
                  <select id="task-frequency" className="text-input select-input" value={frequency} onChange={(event) => setFrequency(event.target.value as TaskFrequency)}>
                    {TASK_FREQUENCIES.map((value) => <option value={value} key={value}>{t(TASK_FREQUENCY_LABELS[value])}</option>)}
                  </select>
                </div>
              )}
              <div className="form-field">
                <label className="field-label" htmlFor="task-due-date">{t("Tanggal tenggat pertama")}</label>
                <input id="task-due-date" className="text-input" type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} required />
              </div>
              <div className="form-field">
                <label className="field-label" htmlFor="task-due-time">{t("Waktu tenggat")}</label>
                <input id="task-due-time" className="text-input" type="time" value={dueTime} onChange={(event) => setDueTime(event.target.value)} required />
              </div>
              <div className="form-field">
                <label className="field-label" htmlFor="task-priority">{t("Prioritas")}</label>
                <select id="task-priority" className="text-input select-input" value={priority} onChange={(event) => setPriority(event.target.value as TaskPriority)}>
                  {(["high", "medium", "low"] as const).map((value) => <option value={value} key={value}>{t(TASK_PRIORITY_LABELS[value])}</option>)}
                </select>
              </div>
              <div className="form-field">
                <label className="field-label" htmlFor="task-assignee">{t("Tugaskan kepada")}</label>
                <select id="task-assignee" className="text-input select-input" value={assignedTo} onChange={(event) => setAssignedTo(event.target.value)} required>
                  <option value="">{t("Pilih karyawan")}</option>
                  {employees.map((employee) => <option value={employee.uid} key={employee.uid}>{employee.name} · {employee.email}</option>)}
                </select>
              </div>
            </div>
            <div className="form-actions">
              <span className="form-security-note"><Shield size={14} /> {t("Bukti tugas wajib foto dan catatan singkat.")}</span>
              <button type="submit" className="primary-button" disabled={creating || employees.length === 0}>
                {creating ? <span className="button-spinner" /> : <Plus size={16} />}
                {creating ? t("Membuat tugas...") : t("Tugaskan")}
              </button>
            </div>
          </form>
        )}
      </section>

      <section className="employee-section">
        <div className="section-title-row">
          <div><h2>{t("Antrean review")}</h2><p className="muted">{t("Tinjau foto bukti dan catatan yang dikirim karyawan.")}</p></div>
          <span className="count-pill"><ClipboardList size={14} /> {reviewQueue.length} {t("tugas")}</span>
        </div>
        {reviewQueue.length === 0 ? (
          <div className="empty-state glass-panel"><div className="empty-icon"><Check size={22} /></div><h3>{t("Antrean review kosong")}</h3><p className="muted">{t("Tugas yang menunggu persetujuan akan muncul di sini.")}</p></div>
        ) : (
          <div className="task-review-list">
            {reviewQueue.map((submission) => (
              <article className="review-card glass-panel" key={submission.id}>
                <div className="review-card-header">
                  <div className="review-task-icon"><ClipboardList size={18} /></div>
                  <div className="review-task-title"><h3>{submission.taskTitle}</h3><span>{submission.staffName} · {submission.cycleKey}</span></div>
                  <span className="task-status status-review">{t(reviewStatusLabels[submission.status])}</span>
                </div>
                {submission.proofUrl && (
                  <a className="proof-image-link" href={submission.proofUrl} target="_blank" rel="noreferrer">
                    <img className="proof-image" src={submission.proofUrl} alt={`Bukti tugas ${submission.taskTitle}`} loading="lazy" />
                    <span>{t("Lihat foto bukti")} ↗</span>
                  </a>
                )}
                <div className="review-note"><strong>{t("Catatan karyawan")}</strong><p>{submission.note || t("Tidak ada catatan.")}</p></div>
                <div className="review-actions">
                  <label className="revision-note-field">
                    <span className="field-label">{t("Catatan revisi (jika diperlukan)")}</span>
                    <input
                      className="text-input"
                      value={revisionNotes[submission.id] ?? ""}
                      onChange={(event) => setRevisionNotes((current) => ({ ...current, [submission.id]: event.target.value }))}
                      maxLength={500}
                      placeholder={t("Jelaskan perbaikan yang perlu dilakukan")}
                    />
                  </label>
                  <div className="review-buttons">
                    <button className="secondary-button revision-button" type="button" disabled={reviewingId === submission.id} onClick={() => void reviewSubmission(submission, "revision")}>
                      {reviewingId === submission.id ? <span className="button-spinner" /> : <RotateCcw size={15} />} {t("Revisi")}
                    </button>
                    <button className="primary-button" type="button" disabled={reviewingId === submission.id} onClick={() => void reviewSubmission(submission, "completed")}>
                      {reviewingId === submission.id ? <span className="button-spinner" /> : <Check size={16} />} {t("Setujui")}
                    </button>
                    {(() => {
                      const employee = employees.find((item) => item.uid === submission.staffUid);
                      const revisionNote = revisionNotes[submission.id]?.trim() ?? "";
                      const link = employee && revisionNote
                        ? getWhatsAppTaskLink(employee.whatsapp, `Revisi tugas: ${submission.taskTitle}\nCatatan: ${revisionNote}`)
                        : null;
                      return link ? <a className="secondary-button compact-button" href={link} target="_blank" rel="noreferrer"><MessageCircle size={15} /> {t("Kirim ke WA")}</a> : null;
                    })()}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="employee-section">
        <div className="section-title-row task-section-heading">
          <div><h2>{t("Tugas aktif")}</h2><p className="muted">{t("Tugas rutin dan Tugas Langsung yang telah ditugaskan.")}</p></div>
          <div className="task-view-toggle" role="group" aria-label={t("Tampilan tugas")}>
            <button type="button" className={taskDisplayMode === "list" ? "task-view-active" : ""} aria-pressed={taskDisplayMode === "list"} onClick={() => setTaskDisplayMode("list")}>{t("Daftar")}</button>
            <button type="button" className={taskDisplayMode === "month" ? "task-view-active" : ""} aria-pressed={taskDisplayMode === "month"} onClick={() => setTaskDisplayMode("month")}>{t("Bulanan")}</button>
            <button type="button" className={taskDisplayMode === "week" ? "task-view-active" : ""} aria-pressed={taskDisplayMode === "week"} onClick={() => setTaskDisplayMode("week")}>{t("Mingguan")}</button>
          </div>
        </div>
        {tasks.length === 0 ? (
          <div className="empty-state glass-panel"><div className="empty-icon"><ClipboardList size={22} /></div><h3>{t("Belum ada tugas aktif")}</h3><p className="muted">{t("Buat tugas pertama untuk anggota tim Anda.")}</p></div>
        ) : taskDisplayMode === "list" ? (
          <div className="owner-task-list">
            {tasks.map((task) => {
              const employee = employees.find((item) => item.uid === task.assignedTo);
              const emailDetails = makeTaskEmailDetails(task, employee);
              const emailDraft = createTaskEmailDraft(emailDetails);
              const whatsAppLink = task.kind === "adHoc" && employee
                ? getWhatsAppTaskLink(employee.whatsapp, `${t("Tugas Langsung")}: ${task.title}\n${task.description || ""}\n${t("Tenggat")}: ${formatTaskDeadline(task.dueAt)}\n${t("Prioritas")}: ${t(TASK_PRIORITY_LABELS[task.priority])}`)
                : null;
              return (
                <article className="owner-task-row glass-panel" key={task.id}>
                  <div className="quick-icon"><ClipboardList size={18} /></div>
                  <div className="owner-task-copy">
                    <strong>{task.title}</strong>
                    <span>{task.assignedToName || t("Karyawan")} · {task.assignedToRole || t("Tanpa kategori")} · {task.kind === "routine" && task.frequency ? t(TASK_FREQUENCY_LABELS[task.frequency]) : t(task.kind === "meeting" ? "Rapat" : "Tugas Langsung")}</span>
                    <span className="task-list-deadline"><Clock3 size={12} /> {t("Tenggat pertama:")} {formatTaskDeadline(task.dueAt)}</span>
                  </div>
                  <span className={`task-priority-pill priority-${task.priority}`}>{t(TASK_PRIORITY_LABELS[task.priority])}</span>
                  <span className={`task-type-pill ${task.kind === "routine" ? "routine-pill" : task.kind === "meeting" ? "meeting-pill" : "adhoc-pill"}`}>{task.kind === "routine" ? t("RUTIN") : t(task.kind === "meeting" ? "RAPAT" : "TUGAS LANGSUNG")}</span>
                  <div className="task-email-buttons">
                    <button className="secondary-button compact-button" type="button" onClick={() => void handleDownloadTaskPdf(emailDetails)}>
                      <FileDown size={14} /> {t("PDF tugas")}
                    </button>
                    {employee?.email && (
                      <a className="secondary-button compact-button" href={emailDraft.url} target="_blank" rel="noreferrer">
                        <Mail size={14} /> {t("Zoho Mail")}
                      </a>
                    )}
                    {whatsAppLink && <a className="secondary-button compact-button" href={whatsAppLink} target="_blank" rel="noreferrer"><MessageCircle size={14} /> {t("Kirim ke WA")}</a>}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <TaskCalendar
            tasks={tasks}
            submissions={submissions}
            mode={taskDisplayMode}
            onSelect={setSelectedCalendarTask}
          />
        )}
      </section>

      {selectedCalendarTask && createPortal(
        <div className="task-detail-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setSelectedCalendarTask(null);
        }}>
          <motion.section
            className="task-detail-modal glass-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="calendar-task-title"
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
          >
            <header className="task-detail-header">
              <div>
                <div className="eyebrow"><span className="status-dot" /> {t("DETAIL TUGAS")}</div>
                <h2 id="calendar-task-title">{selectedCalendarTask.task.title}</h2>
              </div>
              <button type="button" className="icon-button" aria-label="Tutup detail tugas" onClick={() => setSelectedCalendarTask(null)}><X size={17} /></button>
            </header>
            <div className="task-detail-meta">
              <span className={`task-jobdesk-chip task-jobdesk-${getTaskJobDeskColorIndex(selectedCalendarTask.task.assignedToRole)}`}>{selectedCalendarTask.task.assignedToRole || t("Tanpa kategori")}</span>
              <span className={`task-priority-pill priority-${selectedCalendarTask.task.priority}`}>{t(TASK_PRIORITY_LABELS[selectedCalendarTask.task.priority])}</span>
              <span className="task-deadline-detail"><Clock3 size={14} /> {formatTaskDeadline(selectedCalendarTask.occurrence.dueAt)}</span>
            </div>
            <p className="task-detail-assignee">{t("Ditugaskan kepada")} <strong>{selectedCalendarTask.task.assignedToName || t("Karyawan")}</strong></p>
            <p className="task-detail-description">{selectedCalendarTask.task.description || t("Tidak ada instruksi tambahan.")}</p>
            {(() => {
              const employee = employees.find((item) => item.uid === selectedCalendarTask.task.assignedTo);
              const details = makeTaskEmailDetails(
                selectedCalendarTask.task,
                employee,
                undefined,
                selectedCalendarTask.occurrence.dueAt
              );
              const draft = createTaskEmailDraft(details);
              return (
                <div className="task-email-buttons task-detail-email-actions">
                  <button className="secondary-button compact-button" type="button" onClick={() => void handleDownloadTaskPdf(details)}>
                    <FileDown size={14} /> {t("PDF tugas")}
                  </button>
                  {employee?.email && (
                    <a className="secondary-button compact-button" href={draft.url} target="_blank" rel="noreferrer">
                      <Mail size={14} /> {t("Buka Zoho Mail")}
                    </a>
                  )}
                </div>
              );
            })()}
            {selectedCalendarTask.submission ? (
              <div className="task-detail-submission">
                <span className={`task-status status-${selectedCalendarTask.submission.status}`}>{t(reviewStatusLabels[selectedCalendarTask.submission.status])}</span>
                {selectedCalendarTask.submission.proofUrl && (
                  <a className="proof-image-link" href={selectedCalendarTask.submission.proofUrl} target="_blank" rel="noreferrer">
                    <img className="proof-image" src={selectedCalendarTask.submission.proofUrl} alt={`Bukti tugas ${selectedCalendarTask.task.title}`} />
                    <span>{t("Lihat foto bukti")} ↗</span>
                  </a>
                )}
                <div className="review-note"><strong>{t("Catatan karyawan")}</strong><p>{selectedCalendarTask.submission.note || t("Tidak ada catatan.")}</p></div>
                {selectedCalendarTask.submission.status === "revision" && (
                  <div className="revision-callout"><RotateCcw size={16} /><div><strong>{t("Catatan revisi")}</strong><p>{selectedCalendarTask.submission.revisionNote}</p></div></div>
                )}
                {selectedCalendarTask.submission.status === "pending_review" && (
                  <div className="review-actions task-detail-review">
                    <label className="revision-note-field">
                      <span className="field-label">{t("Catatan revisi (jika diperlukan)")}</span>
                      <input
                        className="text-input"
                        value={revisionNotes[selectedCalendarTask.submission.id] ?? ""}
                        onChange={(event) => setRevisionNotes((current) => ({ ...current, [selectedCalendarTask.submission!.id]: event.target.value }))}
                        maxLength={500}
                        placeholder={t("Jelaskan perbaikan yang perlu dilakukan")}
                      />
                    </label>
                    <div className="review-buttons">
                      <button className="secondary-button revision-button" type="button" disabled={reviewingId === selectedCalendarTask.submission.id} onClick={() => void reviewSubmission(selectedCalendarTask.submission!, "revision")}>
                        <RotateCcw size={15} /> {t("Revisi")}
                      </button>
                      <button className="primary-button" type="button" disabled={reviewingId === selectedCalendarTask.submission.id} onClick={() => void reviewSubmission(selectedCalendarTask.submission!, "completed")}>
                        <Check size={16} /> {t("Setujui")}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="inline-notice"><Clock3 size={16} /> {t("Belum ada bukti yang dikirim untuk periode tenggat ini.")}</div>
            )}
          </motion.section>
        </div>,
        document.body
      )}
    </motion.div>
  );
}
