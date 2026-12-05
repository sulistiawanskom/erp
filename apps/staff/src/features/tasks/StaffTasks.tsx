import { useEffect, useMemo, useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import { createPortal } from "react-dom";
import { collection, doc, onSnapshot, query, serverTimestamp, where, writeBatch } from "firebase/firestore";
import { AlertCircle, Camera, Check, ClipboardList, Clock3, RotateCcw, Shield, UploadCloud, X } from "lucide-react";
import {
  db,
  appendAuditEventToBatch,
  errorMessage,
  getTaskCycleKey,
  getTaskJobDeskColorIndex,
  getTaskOccurrenceForDate,
  getTaskSubmissionId,
  readTaskDueDate,
  TASK_PRIORITY_LABELS,
  TASK_FREQUENCY_LABELS,
  TaskCalendar,
  type TaskCalendarMode,
  type TaskCalendarSelection,
  uploadTaskEvidence,
  type TaskDefinition,
  type TaskSubmission,
  type TaskSubmissionStatus,
  useLanguage
} from "@wawancellcomp/shared";

interface StaffTasksProps {
  staffUid: string;
  staffName: string;
}

interface TaskCardItem {
  task: TaskDefinition;
  cycleKey: string;
  dueAt: Date | null;
  submission: TaskSubmission | null;
  historicalRevision: boolean;
}

const taskStatusLabels: Record<TaskSubmissionStatus, string> = {
  pending_review: "Diterima · Menunggu review",
  revision: "Perlu revisi",
  completed: "Selesai"
};

function formatTaskDeadline(date: Date | null): string {
  if (!date) return "Tenggat belum diatur";
  const dateText = `${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}/${date.getFullYear()}`;
  const timeText = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" }).format(date);
  return `${dateText} ${timeText}`;
}

function readTask(id: string, value: Record<string, unknown>): TaskDefinition | null {
  if (typeof value.title !== "string" || typeof value.assignedTo !== "string") return null;
  const kind = value.kind === "adHoc" || value.kind === "meeting"
    ? value.kind
    : value.kind === "routine" ? "routine" : null;
  if (!kind) return null;
  const frequency = value.frequency === "daily" || value.frequency === "weekly"
    || value.frequency === "monthly" || value.frequency === "yearly"
    ? value.frequency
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
  const status = value.status;
  if (
    typeof value.taskId !== "string"
    || (status !== "pending_review" && status !== "revision" && status !== "completed")
  ) return null;
  return {
    id,
    taskId: value.taskId,
    taskTitle: typeof value.taskTitle === "string" ? value.taskTitle : "Tugas",
    staffUid: typeof value.staffUid === "string" ? value.staffUid : "",
    staffName: typeof value.staffName === "string" ? value.staffName : "",
    cycleKey: typeof value.cycleKey === "string" ? value.cycleKey : "",
    status,
    proofUrl: typeof value.proofUrl === "string" ? value.proofUrl : "",
    note: typeof value.note === "string" ? value.note : "",
    revisionNote: typeof value.revisionNote === "string" ? value.revisionNote : "",
    submittedAt: value.submittedAt
  };
}

function frequencyText(task: TaskDefinition, t: (text: string) => string): string {
  return task.kind === "routine" && task.frequency
    ? `${t("Tugas rutin")} · ${t(TASK_FREQUENCY_LABELS[task.frequency])}`
    : t(task.kind === "meeting" ? "Rapat" : "Tugas Langsung");
}

export function StaffTasks({ staffUid, staffName }: StaffTasksProps) {
  const { t } = useLanguage();
  const [tasks, setTasks] = useState<TaskDefinition[]>([]);
  const [submissions, setSubmissions] = useState<TaskSubmission[]>([]);
  const [tasksReady, setTasksReady] = useState(false);
  const [submissionsReady, setSubmissionsReady] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [files, setFiles] = useState<Record<string, File | undefined>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [savingTaskId, setSavingTaskId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "error" | "success"; text: string } | null>(null);
  const [taskDate, setTaskDate] = useState(() => new Date());
  const [taskDisplayMode, setTaskDisplayMode] = useState<"list" | TaskCalendarMode>("list");
  const [selectedCalendarTask, setSelectedCalendarTask] = useState<TaskCardItem | null>(null);

  useEffect(() => {
    const timerId = window.setInterval(() => setTaskDate(new Date()), 60_000);
    return () => window.clearInterval(timerId);
  }, []);

  useEffect(() => {
    if (!db) {
      setLoadError("Firebase belum dikonfigurasi.");
      setTasksReady(true);
      setSubmissionsReady(true);
      return;
    }
    const assignedTasksQuery = query(collection(db, "tasks"), where("assignedTo", "==", staffUid));
    return onSnapshot(assignedTasksQuery, (snapshot) => {
      const currentTasks = snapshot.docs
        .map((taskDoc) => readTask(taskDoc.id, taskDoc.data()))
        .filter((task): task is TaskDefinition => task !== null && task.active);
      setTasks(currentTasks.sort((a, b) => a.title.localeCompare(b.title)));
      setTasksReady(true);
      setLoadError("");
    }, (snapshotError) => {
      setLoadError(snapshotError.message);
      setTasksReady(true);
    });
  }, [staffUid]);

  useEffect(() => {
    if (!db) return;
    const ownSubmissionsQuery = query(collection(db, "taskSubmissions"), where("staffUid", "==", staffUid));
    return onSnapshot(ownSubmissionsQuery, (snapshot) => {
      const ownSubmissions = snapshot.docs
        .map((submissionDoc) => readSubmission(submissionDoc.id, submissionDoc.data()))
        .filter((submission): submission is TaskSubmission => submission !== null);
      setSubmissions(ownSubmissions);
      setSubmissionsReady(true);
    }, (snapshotError) => {
      setLoadError(snapshotError.message);
      setSubmissionsReady(true);
    });
  }, [staffUid]);

  const taskCards = useMemo(() => {
    const currentTasks = tasks.map((task) => {
      const dueAt = getTaskOccurrenceForDate(task, taskDate) ?? task.dueAt;
      const cycleKey = dueAt
        ? getTaskCycleKey(task.kind, task.frequency, dueAt)
        : getTaskCycleKey(task.kind, task.frequency, taskDate);
      const id = getTaskSubmissionId(task.id, cycleKey);
      return {
        task,
        cycleKey,
        dueAt,
        submission: submissions.find((submission) => submission.id === id) ?? null,
        historicalRevision: false
      };
    });
    const currentSubmissionIds = new Set(currentTasks.map((item) => getTaskSubmissionId(item.task.id, item.cycleKey)));
    const oldRevisions = submissions
      .filter((submission) => submission.status === "revision" && !currentSubmissionIds.has(submission.id))
      .flatMap((submission) => {
        const task = tasks.find((item) => item.id === submission.taskId);
        return task ? [{ task, cycleKey: submission.cycleKey, dueAt: task.dueAt, submission, historicalRevision: true }] : [];
      });
    const priority = (item: TaskCardItem) => item.submission?.status === "revision" ? 0
      : item.submission?.status === "pending_review" ? 1
        : item.submission?.status === "completed" ? 3 : 2;
    return [...oldRevisions, ...currentTasks]
      .sort((a, b) => priority(a) - priority(b) || a.task.title.localeCompare(b.task.title));
  }, [tasks, submissions, taskDate]);

  function openCalendarTask(selection: TaskCalendarSelection) {
    setSelectedCalendarTask({
      task: selection.task,
      cycleKey: selection.occurrence.cycleKey,
      dueAt: selection.occurrence.dueAt,
      submission: selection.submission,
      historicalRevision: false
    });
  }

  async function submitTask(event: FormEvent<HTMLFormElement>, item: TaskCardItem) {
    event.preventDefault();
    const taskKey = getTaskSubmissionId(item.task.id, item.cycleKey);
    const file = files[taskKey];
    const note = notes[taskKey]?.trim() ?? "";
    if (!file) {
      setFeedback({ type: "error", text: "Pilih foto bukti sebelum mengirim tugas." });
      return;
    }
    if (!note) {
      setFeedback({ type: "error", text: "Catatan singkat wajib diisi." });
      return;
    }
    if (!db) {
      setFeedback({ type: "error", text: "Firebase belum dikonfigurasi." });
      return;
    }

    setSavingTaskId(taskKey);
    setFeedback(null);
    let uploadedUrl = "";
    try {
      uploadedUrl = await uploadTaskEvidence(file);
      const submissionRef = doc(db, "taskSubmissions", taskKey);
      const submittedFields = {
        status: "pending_review" as const,
        proofUrl: uploadedUrl,
        note,
        revisionNote: "",
        submittedAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      const batch = writeBatch(db);
      if (item.submission) {
        batch.update(submissionRef, submittedFields);
      } else {
        batch.set(submissionRef, {
          taskId: item.task.id,
          taskTitle: item.task.title,
          staffUid,
          staffName,
          cycleKey: item.cycleKey,
          ...submittedFields
        });
      }
      appendAuditEventToBatch(batch, db, {
        actorUid: staffUid,
        action: "submitted",
        entity: "taskSubmission",
        entityId: taskKey
      });
      await batch.commit();
      setFiles((current) => ({ ...current, [taskKey]: undefined }));
      setNotes((current) => ({ ...current, [taskKey]: "" }));
      setFeedback({ type: "success", text: `Bukti "${item.task.title}" diterima dan menunggu review owner.` });
      setSelectedCalendarTask(null);
    } catch (submitError) {
      const detail = errorMessage(submitError);
      setFeedback({
        type: "error",
        text: uploadedUrl
          ? `Foto sudah terunggah, tetapi pengiriman tugas gagal. Coba kirim kembali. Detail: ${detail}`
          : `Tugas gagal dikirim. Detail: ${detail}`
      });
    } finally {
      setSavingTaskId(null);
    }
  }

  return (
    <motion.div className="page-stack" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <section className="page-heading">
        <div>
          <div className="eyebrow"><span className="status-dot" /> {t("TUGAS SAYA")}</div>
          <h1>{t("Daftar tugas")}<span className="brand-accent">.</span></h1>
          <p className="muted">{t("Unggah foto bukti dan catatan singkat untuk menyelesaikan tugas.")}</p>
        </div>
        <span className="role-pill"><ClipboardList size={14} /> {taskCards.length} {t("tugas")}</span>
      </section>

      {feedback && (
        <div className={`feedback-banner ${feedback.type === "error" ? "feedback-error" : "feedback-success"}`} role="status">
          {feedback.type === "success" ? <Check size={17} /> : <AlertCircle size={17} />}
          <span>{feedback.text}</span>
        </div>
      )}
      {loadError && <div className="feedback-banner feedback-error" role="alert"><AlertCircle size={17} /><span>{t("Tugas gagal dimuat")}: {loadError}</span></div>}

      {!tasksReady || !submissionsReady ? (
        <div className="full-screen-loader task-loader"><span className="loader-ring" />{t("Memuat tugas...")}</div>
      ) : taskCards.length === 0 ? (
        <div className="empty-state glass-panel"><div className="empty-icon"><ClipboardList size={22} /></div><h3>{t("Belum ada tugas")}</h3><p className="muted">{t("Tugas dari owner akan muncul di halaman ini.")}</p></div>
      ) : (
        <>
          <div className="task-view-toggle" role="group" aria-label={t("Tampilan tugas")}>
            <button type="button" className={taskDisplayMode === "list" ? "task-view-active" : ""} aria-pressed={taskDisplayMode === "list"} onClick={() => setTaskDisplayMode("list")}>{t("Daftar")}</button>
            <button type="button" className={taskDisplayMode === "month" ? "task-view-active" : ""} aria-pressed={taskDisplayMode === "month"} onClick={() => setTaskDisplayMode("month")}>{t("Bulanan")}</button>
            <button type="button" className={taskDisplayMode === "week" ? "task-view-active" : ""} aria-pressed={taskDisplayMode === "week"} onClick={() => setTaskDisplayMode("week")}>{t("Mingguan")}</button>
          </div>
          {taskDisplayMode === "list" ? (
            <section className="staff-task-list">
              {taskCards.map((item) => {
                const taskKey = getTaskSubmissionId(item.task.id, item.cycleKey);
                const submission = item.submission;
                const canSubmit = !submission || submission.status === "revision";
                const remaining = item.dueAt ? item.dueAt.getTime() - taskDate.getTime() : Number.POSITIVE_INFINITY;
                const deadlineClass = !submission && remaining < 0 ? "deadline-overdue"
                  : !submission && remaining <= 24 * 60 * 60 * 1000 ? "deadline-soon" : "";
                return (
                  <article className={`staff-task-card glass-panel ${submission?.status === "revision" ? "task-needs-revision" : ""}`} key={`${taskKey}${item.historicalRevision ? "-revision" : ""}`}>
                    <header className="staff-task-header">
                      <span className="staff-task-icon"><ClipboardList size={19} /></span>
                      <div className="staff-task-title"><h2>{item.task.title}</h2><span>{frequencyText(item.task, t)} · {t("Periode")} {item.cycleKey}</span></div>
                      {submission ? (
                        <span className={`task-status status-${submission.status}`}>{t(taskStatusLabels[submission.status])}</span>
                      ) : (
                        <span className="task-status status-assigned">{t("Belum dikerjakan")}</span>
                      )}
                    </header>
                    <div className="task-card-meta">
                      <span className={`task-jobdesk-chip task-jobdesk-${getTaskJobDeskColorIndex(item.task.assignedToRole)}`}>{item.task.assignedToRole || "Tanpa kategori"}</span>
                      <span className={`task-priority-pill priority-${item.task.priority}`}>{t(TASK_PRIORITY_LABELS[item.task.priority])}</span>
                      <span className={`task-deadline-pill ${deadlineClass}`}><Clock3 size={12} /> {formatTaskDeadline(item.dueAt)}</span>
                    </div>
                    {item.task.description && <p className="staff-task-description">{item.task.description}</p>}

                    {submission?.status === "revision" && (
                      <div className="revision-callout"><RotateCcw size={16} /><div><strong>{t("Revisi dari owner")}</strong><p>{submission.revisionNote || t("Owner meminta tugas ini diperbaiki.")}</p></div></div>
                    )}
                    {submission && submission.status !== "revision" && (
                      <div className="submitted-proof">
                        {submission.proofUrl && <a href={submission.proofUrl} target="_blank" rel="noreferrer"><Camera size={15} /> {t("Lihat foto bukti")}</a>}
                        <p>{submission.note}</p>
                        {submission.status === "pending_review" && <span><Clock3 size={13} /> {t("Bukti sudah diterima dan menunggu review.")}</span>}
                        {submission.status === "completed" && <span><Check size={13} /> {t("Disetujui owner.")}</span>}
                      </div>
                    )}

                    {canSubmit && (
                      <form className="task-proof-form" onSubmit={(event) => void submitTask(event, item)}>
                        <label className="field-label" htmlFor={`proof-${taskKey}`}>{t("Foto bukti")} <span>· {t("wajib")} · {t("maks. 10 MB")}</span></label>
                        <label className={`proof-file-picker ${files[taskKey] ? "proof-file-selected" : ""}`} htmlFor={`proof-${taskKey}`}>
                          <input
                            id={`proof-${taskKey}`}
                            type="file"
                            accept="image/*"
                            capture="environment"
                            onChange={(event) => setFiles((current) => ({ ...current, [taskKey]: event.target.files?.[0] }))}
                          />
                          <UploadCloud size={19} />
                          <span>{files[taskKey]?.name || t("Pilih atau ambil foto bukti")}</span>
                        </label>
                        <label className="field-label" htmlFor={`note-${taskKey}`}>{t("Catatan singkat")} <span>· {t("wajib")}</span></label>
                        <textarea
                          id={`note-${taskKey}`}
                          className="text-input text-area"
                          rows={2}
                          maxLength={1000}
                          value={notes[taskKey] ?? ""}
                          onChange={(event) => setNotes((current) => ({ ...current, [taskKey]: event.target.value }))}
                          placeholder={t("Jelaskan hasil pekerjaan secara singkat")}
                          required
                        />
                        <div className="task-proof-actions">
                          <span className="form-security-note"><Shield size={14} /> {t("Foto diunggah ke penyimpanan Cloudinary.")}</span>
                          <button className="primary-button" type="submit" disabled={savingTaskId !== null}>
                            {savingTaskId === taskKey ? <span className="button-spinner" /> : <UploadCloud size={16} />}
                            {savingTaskId === taskKey ? t("Mengirim bukti...") : submission ? t("Kirim ulang untuk review") : t("Kirim bukti tugas")}
                          </button>
                        </div>
                      </form>
                    )}
                  </article>
                );
              })}
            </section>
          ) : (
            <TaskCalendar tasks={tasks} submissions={submissions} mode={taskDisplayMode} onSelect={openCalendarTask} />
          )}
        </>
      )}

      {selectedCalendarTask && createPortal(
        <div className="task-detail-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setSelectedCalendarTask(null);
        }}>
          <motion.section
            className="task-detail-modal glass-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="staff-calendar-task-title"
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
          >
            <header className="task-detail-header">
              <div>
                <div className="eyebrow"><span className="status-dot" /> {t("DETAIL TUGAS")}</div>
                <h2 id="staff-calendar-task-title">{selectedCalendarTask.task.title}</h2>
              </div>
              <button type="button" className="icon-button" aria-label="Tutup detail tugas" onClick={() => setSelectedCalendarTask(null)}><X size={17} /></button>
            </header>
            <div className="task-detail-meta">
              <span className={`task-jobdesk-chip task-jobdesk-${getTaskJobDeskColorIndex(selectedCalendarTask.task.assignedToRole)}`}>{selectedCalendarTask.task.assignedToRole || "Tanpa kategori"}</span>
              <span className={`task-priority-pill priority-${selectedCalendarTask.task.priority}`}>{t(TASK_PRIORITY_LABELS[selectedCalendarTask.task.priority])}</span>
              <span className="task-deadline-detail"><Clock3 size={14} /> {formatTaskDeadline(selectedCalendarTask.dueAt)}</span>
              {selectedCalendarTask.submission && <span className={`task-status status-${selectedCalendarTask.submission.status}`}>{taskStatusLabels[selectedCalendarTask.submission.status]}</span>}
            </div>
            <p className="task-detail-assignee">{frequencyText(selectedCalendarTask.task, t)} · {t("Periode")} {selectedCalendarTask.cycleKey}</p>
            <p className="task-detail-description">{selectedCalendarTask.task.description || t("Tidak ada instruksi tambahan.")}</p>
            {selectedCalendarTask.submission && selectedCalendarTask.submission.status !== "revision" && (
              <div className="submitted-proof">
                {selectedCalendarTask.submission.proofUrl && <a href={selectedCalendarTask.submission.proofUrl} target="_blank" rel="noreferrer"><Camera size={15} /> Lihat foto bukti</a>}
                <p>{selectedCalendarTask.submission.note}</p>
                {selectedCalendarTask.submission.status === "pending_review" && <span><Clock3 size={13} /> Bukti sudah diterima dan menunggu review.</span>}
                {selectedCalendarTask.submission.status === "completed" && <span><Check size={13} /> Disetujui owner.</span>}
              </div>
            )}
            {selectedCalendarTask.submission?.status === "revision" && (
              <div className="revision-callout"><RotateCcw size={16} /><div><strong>Revisi dari owner</strong><p>{selectedCalendarTask.submission.revisionNote || "Owner meminta tugas ini diperbaiki."}</p></div></div>
            )}
            {(!selectedCalendarTask.submission || selectedCalendarTask.submission.status === "revision") && (() => {
              const taskKey = getTaskSubmissionId(selectedCalendarTask.task.id, selectedCalendarTask.cycleKey);
              return (
                <form className="task-proof-form task-detail-proof-form" onSubmit={(event) => void submitTask(event, selectedCalendarTask)}>
                  <label className="field-label" htmlFor={`modal-proof-${taskKey}`}>Foto bukti <span>· wajib · maks. 10 MB</span></label>
                  <label className={`proof-file-picker ${files[taskKey] ? "proof-file-selected" : ""}`} htmlFor={`modal-proof-${taskKey}`}>
                    <input
                      id={`modal-proof-${taskKey}`}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={(event) => setFiles((current) => ({ ...current, [taskKey]: event.target.files?.[0] }))}
                    />
                    <UploadCloud size={19} />
                    <span>{files[taskKey]?.name || "Pilih atau ambil foto bukti"}</span>
                  </label>
                  <label className="field-label" htmlFor={`modal-note-${taskKey}`}>Catatan singkat <span>· wajib</span></label>
                  <textarea
                    id={`modal-note-${taskKey}`}
                    className="text-input text-area"
                    rows={2}
                    maxLength={1000}
                    value={notes[taskKey] ?? ""}
                    onChange={(event) => setNotes((current) => ({ ...current, [taskKey]: event.target.value }))}
                    placeholder="Jelaskan hasil pekerjaan secara singkat"
                    required
                  />
                  <div className="task-proof-actions">
                    <span className="form-security-note"><Shield size={14} /> Foto diunggah ke penyimpanan Cloudinary.</span>
                    <button className="primary-button" type="submit" disabled={savingTaskId !== null}>
                      {savingTaskId === taskKey ? <span className="button-spinner" /> : <UploadCloud size={16} />}
                      {savingTaskId === taskKey ? "Mengirim bukti..." : selectedCalendarTask.submission ? "Kirim ulang untuk review" : "Kirim bukti tugas"}
                    </button>
                  </div>
                </form>
              );
            })()}
          </motion.section>
        </div>,
        document.body
      )}
    </motion.div>
  );
}
