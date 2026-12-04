import { useEffect, useMemo, useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import { collection, doc, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where } from "firebase/firestore";
import { AlertCircle, Camera, Check, ClipboardList, Clock3, RotateCcw, Shield, UploadCloud } from "lucide-react";
import {
  db,
  errorMessage,
  getTaskCycleKey,
  getTaskSubmissionId,
  TASK_FREQUENCY_LABELS,
  uploadTaskEvidence,
  type TaskDefinition,
  type TaskSubmission,
  type TaskSubmissionStatus
} from "@wawancellcomp/shared";

interface StaffTasksProps {
  staffUid: string;
  staffName: string;
}

interface TaskCardItem {
  task: TaskDefinition;
  cycleKey: string;
  submission: TaskSubmission | null;
  historicalRevision: boolean;
}

const taskStatusLabels: Record<TaskSubmissionStatus, string> = {
  pending_review: "Diterima · Menunggu review",
  revision: "Perlu revisi",
  completed: "Selesai"
};

function readTask(id: string, value: Record<string, unknown>): TaskDefinition | null {
  if (typeof value.title !== "string" || typeof value.assignedTo !== "string") return null;
  const kind = value.kind === "adHoc" ? "adHoc" : value.kind === "routine" ? "routine" : null;
  if (!kind) return null;
  const frequency = value.frequency === "daily" || value.frequency === "weekly"
    || value.frequency === "monthly" || value.frequency === "yearly"
    ? value.frequency
    : null;
  return {
    id,
    title: value.title,
    description: typeof value.description === "string" ? value.description : "",
    kind,
    frequency,
    assignedTo: value.assignedTo,
    assignedToName: typeof value.assignedToName === "string" ? value.assignedToName : "",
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

function frequencyText(task: TaskDefinition): string {
  return task.kind === "routine" && task.frequency
    ? `Rutin · ${TASK_FREQUENCY_LABELS[task.frequency]}`
    : "Tugas dadakan";
}

export function StaffTasks({ staffUid, staffName }: StaffTasksProps) {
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
      const cycleKey = getTaskCycleKey(task.kind, task.frequency, taskDate);
      const id = getTaskSubmissionId(task.id, cycleKey);
      return {
        task,
        cycleKey,
        submission: submissions.find((submission) => submission.id === id) ?? null,
        historicalRevision: false
      };
    });
    const currentSubmissionIds = new Set(currentTasks.map((item) => getTaskSubmissionId(item.task.id, item.cycleKey)));
    const oldRevisions = submissions
      .filter((submission) => submission.status === "revision" && !currentSubmissionIds.has(submission.id))
      .flatMap((submission) => {
        const task = tasks.find((item) => item.id === submission.taskId);
        return task ? [{ task, cycleKey: submission.cycleKey, submission, historicalRevision: true }] : [];
      });
    const priority = (item: TaskCardItem) => item.submission?.status === "revision" ? 0
      : item.submission?.status === "pending_review" ? 1
        : item.submission?.status === "completed" ? 3 : 2;
    return [...oldRevisions, ...currentTasks]
      .sort((a, b) => priority(a) - priority(b) || a.task.title.localeCompare(b.task.title));
  }, [tasks, submissions, taskDate]);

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
      if (item.submission) {
        await updateDoc(submissionRef, submittedFields);
      } else {
        await setDoc(submissionRef, {
          taskId: item.task.id,
          taskTitle: item.task.title,
          staffUid,
          staffName,
          cycleKey: item.cycleKey,
          ...submittedFields
        });
      }
      setFiles((current) => ({ ...current, [taskKey]: undefined }));
      setNotes((current) => ({ ...current, [taskKey]: "" }));
      setFeedback({ type: "success", text: `Bukti "${item.task.title}" diterima dan menunggu review owner.` });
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
          <div className="eyebrow"><span className="status-dot" /> TUGAS SAYA</div>
          <h1>Daftar tugas<span className="brand-accent">.</span></h1>
          <p className="muted">Unggah foto bukti dan catatan singkat untuk menyelesaikan tugas.</p>
        </div>
        <span className="role-pill"><ClipboardList size={14} /> {taskCards.length} tugas</span>
      </section>

      {feedback && (
        <div className={`feedback-banner ${feedback.type === "error" ? "feedback-error" : "feedback-success"}`} role="status">
          {feedback.type === "success" ? <Check size={17} /> : <AlertCircle size={17} />}
          <span>{feedback.text}</span>
        </div>
      )}
      {loadError && <div className="feedback-banner feedback-error" role="alert"><AlertCircle size={17} /><span>Tugas gagal dimuat: {loadError}</span></div>}

      {!tasksReady || !submissionsReady ? (
        <div className="full-screen-loader task-loader"><span className="loader-ring" />Memuat tugas...</div>
      ) : taskCards.length === 0 ? (
        <div className="empty-state glass-panel"><div className="empty-icon"><ClipboardList size={22} /></div><h3>Belum ada tugas</h3><p className="muted">Tugas dari owner akan muncul di halaman ini.</p></div>
      ) : (
        <section className="staff-task-list">
          {taskCards.map((item) => {
            const taskKey = getTaskSubmissionId(item.task.id, item.cycleKey);
            const submission = item.submission;
            const canSubmit = !submission || submission.status === "revision";
            return (
              <article className={`staff-task-card glass-panel ${submission?.status === "revision" ? "task-needs-revision" : ""}`} key={`${taskKey}${item.historicalRevision ? "-revision" : ""}`}>
                <header className="staff-task-header">
                  <span className="staff-task-icon"><ClipboardList size={19} /></span>
                  <div className="staff-task-title"><h2>{item.task.title}</h2><span>{frequencyText(item.task)} · Periode {item.cycleKey}</span></div>
                  {submission ? (
                    <span className={`task-status status-${submission.status}`}>{taskStatusLabels[submission.status]}</span>
                  ) : (
                    <span className="task-status status-assigned">Belum dikerjakan</span>
                  )}
                </header>

                {item.task.description && <p className="staff-task-description">{item.task.description}</p>}

                {submission?.status === "revision" && (
                  <div className="revision-callout"><RotateCcw size={16} /><div><strong>Revisi dari owner</strong><p>{submission.revisionNote || "Owner meminta tugas ini diperbaiki."}</p></div></div>
                )}
                {submission && submission.status !== "revision" && (
                  <div className="submitted-proof">
                    {submission.proofUrl && <a href={submission.proofUrl} target="_blank" rel="noreferrer"><Camera size={15} /> Lihat foto bukti</a>}
                    <p>{submission.note}</p>
                    {submission.status === "pending_review" && <span><Clock3 size={13} /> Bukti sudah diterima dan menunggu review.</span>}
                    {submission.status === "completed" && <span><Check size={13} /> Disetujui owner.</span>}
                  </div>
                )}

                {canSubmit && (
                  <form className="task-proof-form" onSubmit={(event) => void submitTask(event, item)}>
                    <label className="field-label" htmlFor={`proof-${taskKey}`}>Foto bukti <span>· wajib · maks. 10 MB</span></label>
                    <label className={`proof-file-picker ${files[taskKey] ? "proof-file-selected" : ""}`} htmlFor={`proof-${taskKey}`}>
                      <input
                        id={`proof-${taskKey}`}
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={(event) => setFiles((current) => ({ ...current, [taskKey]: event.target.files?.[0] }))}
                      />
                      <UploadCloud size={19} />
                      <span>{files[taskKey]?.name || "Pilih atau ambil foto bukti"}</span>
                    </label>
                    <label className="field-label" htmlFor={`note-${taskKey}`}>Catatan singkat <span>· wajib</span></label>
                    <textarea
                      id={`note-${taskKey}`}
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
                        {savingTaskId === taskKey ? "Mengirim bukti..." : submission ? "Kirim ulang untuk review" : "Kirim bukti tugas"}
                      </button>
                    </div>
                  </form>
                )}
              </article>
            );
          })}
        </section>
      )}
    </motion.div>
  );
}
