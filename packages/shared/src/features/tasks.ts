import { Timestamp } from "firebase/firestore";
import type { TaskFrequency } from "../types";
import { uploadCloudinaryImage } from "./cloudinary";

export type TaskKind = "routine" | "adHoc" | "meeting";
export type TaskSubmissionStatus = "pending_review" | "revision" | "completed";
export type TaskPriority = "high" | "medium" | "low";

export interface TaskDefinition {
  id: string;
  title: string;
  description: string;
  kind: TaskKind;
  frequency: TaskFrequency | null;
  dueAt: Date | null;
  priority: TaskPriority;
  assignedTo: string;
  assignedToName: string;
  assignedToRole: string;
  active: boolean;
}

export interface TaskOccurrence {
  cycleKey: string;
  dueAt: Date;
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

export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  high: "Tinggi",
  medium: "Sedang",
  low: "Rendah"
};

export function readTaskDueDate(value: unknown): Date | null {
  if (value instanceof Timestamp) return value.toDate();
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  return null;
}

function localDayNumber(date: Date): number {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);
}

function getDailyOccurrence(anchor: Date, index: number): Date {
  const occurrence = new Date(anchor);
  occurrence.setDate(anchor.getDate() + index);
  return occurrence;
}

function getWeeklyOccurrence(anchor: Date, index: number): Date {
  const occurrence = new Date(anchor);
  occurrence.setDate(anchor.getDate() + index * 7);
  return occurrence;
}

function getMonthlyOccurrence(anchor: Date, index: number): Date {
  const targetMonth = new Date(anchor.getFullYear(), anchor.getMonth() + index, 1);
  const finalDay = new Date(targetMonth.getFullYear(), targetMonth.getMonth() + 1, 0).getDate();
  targetMonth.setHours(anchor.getHours(), anchor.getMinutes(), anchor.getSeconds(), anchor.getMilliseconds());
  targetMonth.setDate(Math.min(anchor.getDate(), finalDay));
  return targetMonth;
}

function getYearlyOccurrence(anchor: Date, index: number): Date {
  const targetYear = new Date(anchor.getFullYear() + index, anchor.getMonth(), 1);
  const finalDay = new Date(targetYear.getFullYear(), targetYear.getMonth() + 1, 0).getDate();
  targetYear.setHours(anchor.getHours(), anchor.getMinutes(), anchor.getSeconds(), anchor.getMilliseconds());
  targetYear.setDate(Math.min(anchor.getDate(), finalDay));
  return targetYear;
}

function getOccurrenceAtIndex(task: TaskDefinition, index: number): Date {
  const anchor = task.dueAt;
  if (!anchor) throw new Error("Tugas kalender harus memiliki tenggat.");
  if (task.kind !== "routine") return new Date(anchor);
  if (!task.frequency) throw new Error("Tugas rutin harus memiliki frekuensi.");
  if (task.frequency === "daily") return getDailyOccurrence(anchor, index);
  if (task.frequency === "weekly") return getWeeklyOccurrence(anchor, index);
  if (task.frequency === "monthly") return getMonthlyOccurrence(anchor, index);
  if (task.frequency === "yearly") return getYearlyOccurrence(anchor, index);
  throw new Error("Frekuensi tugas tidak valid.");
}

function getFirstOccurrenceIndex(task: TaskDefinition, from: Date): number {
  const anchor = task.dueAt;
  if (!anchor || task.kind !== "routine") return 0;
  if (task.frequency === "daily") {
    return Math.max(0, localDayNumber(from) - localDayNumber(anchor));
  }
  if (task.frequency === "weekly") {
    return Math.max(0, Math.ceil((localDayNumber(from) - localDayNumber(anchor)) / 7));
  }
  if (task.frequency === "monthly") {
    return Math.max(0, (from.getFullYear() - anchor.getFullYear()) * 12 + from.getMonth() - anchor.getMonth());
  }
  if (task.frequency === "yearly") {
    return Math.max(0, from.getFullYear() - anchor.getFullYear());
  }
  return 0;
}

export function getTaskOccurrenceForDate(task: TaskDefinition, date: Date): Date | null {
  if (!task.dueAt) return null;
  if (task.kind !== "routine") return new Date(task.dueAt);
  if (!task.frequency) throw new Error("Tugas rutin harus memiliki frekuensi.");
  if (task.frequency === "weekly") {
    const occurrence = new Date(date);
    const daysSinceMonday = (occurrence.getDay() + 6) % 7;
    occurrence.setDate(occurrence.getDate() - daysSinceMonday + (task.dueAt.getDay() + 6) % 7);
    occurrence.setHours(
      task.dueAt.getHours(),
      task.dueAt.getMinutes(),
      task.dueAt.getSeconds(),
      task.dueAt.getMilliseconds()
    );
    return occurrence < task.dueAt ? new Date(task.dueAt) : occurrence;
  }

  return getOccurrenceAtIndex(task, getFirstOccurrenceIndex(task, date));
}

export function getTaskOccurrences(task: TaskDefinition, from: Date, to: Date): TaskOccurrence[] {
  if (!task.dueAt || to < from) return [];
  let index = getFirstOccurrenceIndex(task, from);
  let occurrence = getOccurrenceAtIndex(task, index);
  while (occurrence < from && task.kind === "routine") {
    index += 1;
    occurrence = getOccurrenceAtIndex(task, index);
  }

  const occurrences: TaskOccurrence[] = [];
  while (occurrence <= to && (task.kind === "routine" || index === 0)) {
    occurrences.push({
      dueAt: occurrence,
      cycleKey: getTaskCycleKey(task.kind, task.frequency, occurrence)
    });
    if (task.kind !== "routine") break;
    index += 1;
    occurrence = getOccurrenceAtIndex(task, index);
  }
  return occurrences;
}

export function getTaskCycleKey(kind: TaskKind, frequency: TaskFrequency | null, date = new Date()): string {
  if (kind !== "routine") return "once";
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
  try {
    return await uploadCloudinaryImage(file);
  } catch (error) {
    if (error instanceof Error && error.message === "File harus berupa gambar.") {
      throw new Error("Bukti tugas harus berupa file gambar.");
    }
    if (error instanceof Error && error.message.startsWith("Ukuran gambar maksimal")) {
      throw new Error("Ukuran foto bukti maksimal 10 MB.");
    }
    throw error;
  }
}
