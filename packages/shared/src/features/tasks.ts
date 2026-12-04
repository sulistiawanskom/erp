import type { TaskFrequency } from "../types";

export type TaskKind = "routine" | "adHoc";
export type TaskSubmissionStatus = "pending_review" | "revision" | "completed";

export interface TaskDefinition {
  id: string;
  title: string;
  description: string;
  kind: TaskKind;
  frequency: TaskFrequency | null;
  assignedTo: string;
  assignedToName: string;
  active: boolean;
}

export interface TaskSubmission {
  id: string;
  taskId: string;
  taskTitle: string;
  staffUid: string;
  staffName: string;
  cycleKey: string;
  status: TaskSubmissionStatus;
  proofUrl: string;
  note: string;
  revisionNote: string;
  submittedAt?: unknown;
}

export const TASK_FREQUENCIES: TaskFrequency[] = ["daily", "weekly", "monthly", "yearly"];

export const TASK_FREQUENCY_LABELS: Record<TaskFrequency, string> = {
  daily: "Harian",
  weekly: "Mingguan",
  monthly: "Bulanan",
  yearly: "Tahunan"
};

export function getTaskCycleKey(kind: TaskKind, frequency: TaskFrequency | null, date = new Date()): string {
  if (kind === "adHoc") return "once";
  if (!frequency) throw new Error("Tugas rutin harus memiliki frekuensi.");

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  if (frequency === "daily") {
    return `${year}-${month}-${String(date.getDate()).padStart(2, "0")}`;
  }
  if (frequency === "monthly") return `${year}-${month}`;
  if (frequency === "yearly") return String(year);

  const weekStart = new Date(year, date.getMonth(), date.getDate());
  const daysSinceMonday = (weekStart.getDay() + 6) % 7;
  weekStart.setDate(weekStart.getDate() - daysSinceMonday);
  const weekYear = weekStart.getFullYear();
  const weekMonth = String(weekStart.getMonth() + 1).padStart(2, "0");
  return `week-${weekYear}-${weekMonth}-${String(weekStart.getDate()).padStart(2, "0")}`;
}

export function getTaskSubmissionId(taskId: string, cycleKey: string): string {
  return `${taskId}_${cycleKey}`;
}

export async function uploadTaskEvidence(file: File): Promise<string> {
  const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME;
  const uploadPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET;
  if (!cloudName || !uploadPreset || cloudName.startsWith("your_") || uploadPreset.startsWith("your_")) {
    throw new Error("Konfigurasi Cloudinary belum lengkap. Isi cloud name dan unsigned upload preset di .env.local.");
  }
  if (!file.type.startsWith("image/")) {
    throw new Error("Bukti tugas harus berupa file gambar.");
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error("Ukuran foto bukti maksimal 10 MB.");
  }

  const formData = new FormData();
  formData.append("file", file);
  formData.append("upload_preset", uploadPreset);

  const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`, {
    method: "POST",
    body: formData
  });
  const result = await response.json() as { secure_url?: unknown; error?: { message?: unknown } };
  if (!response.ok || typeof result.secure_url !== "string") {
    const message = typeof result.error?.message === "string" ? result.error.message : `Cloudinary mengembalikan HTTP ${response.status}.`;
    throw new Error(message);
  }
  return result.secure_url;
}
