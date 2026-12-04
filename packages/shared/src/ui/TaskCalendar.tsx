import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Clock3 } from "lucide-react";
import {
  getTaskOccurrences,
  getTaskSubmissionId,
  TASK_PRIORITY_LABELS,
  type TaskDefinition,
  type TaskOccurrence,
  type TaskSubmission
} from "../features/tasks";
import { useLanguage } from "../i18n/LanguageProvider";

export type TaskCalendarMode = "month" | "week";

export interface TaskCalendarSelection {
  task: TaskDefinition;
  occurrence: TaskOccurrence;
  submission: TaskSubmission | null;
}

interface TaskCalendarProps {
  tasks: TaskDefinition[];
  submissions: TaskSubmission[];
  mode: TaskCalendarMode;
  onSelect: (selection: TaskCalendarSelection) => void;
}

interface CalendarItem extends TaskCalendarSelection {
  deadlineState: "upcoming" | "soon" | "overdue" | "review" | "revision" | "completed";
}

function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function startOfWeek(date: Date): Date {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
}

export function getTaskJobDeskColorIndex(role: string): number {
  let hash = 0;
  for (let index = 0; index < role.length; index += 1) {
    hash = (hash + role.charCodeAt(index)) % 6;
  }
  return hash;
}

function getDeadlineState(submission: TaskSubmission | null, dueAt: Date, now: Date): CalendarItem["deadlineState"] {
  if (submission?.status === "pending_review") return "review";
  if (submission?.status === "revision") return "revision";
  if (submission?.status === "completed") return "completed";
  const remaining = dueAt.getTime() - now.getTime();
  return remaining < 0 ? "overdue" : remaining <= 24 * 60 * 60 * 1000 ? "soon" : "upcoming";
}

function formatTime(date: Date, locale: string): string {
  return new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(date);
}

function formatCalendarHeading(date: Date, mode: TaskCalendarMode, locale: string): string {
  if (mode === "month") {
    return new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(date);
  }
  const start = startOfWeek(date);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  const monthDay = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" });
  return `${monthDay.format(start)} – ${monthDay.format(end)} ${end.getFullYear()}`;
}

export function TaskCalendar({ tasks, submissions, mode, onSelect }: TaskCalendarProps) {
  const { language, t } = useLanguage();
  const locale = language === "en" ? "en-GB" : "id-ID";
  const weekDays = Array.from({ length: 7 }, (_, index) =>
    new Intl.DateTimeFormat(locale, { weekday: "short" }).format(new Date(2024, 0, index + 1))
  );
  const [anchorDate, setAnchorDate] = useState(() => new Date());
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timerId = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timerId);
  }, []);

  const { days, itemsByDay, unscheduledCount } = useMemo(() => {
    const firstDay = mode === "month"
      ? new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1)
      : startOfWeek(anchorDate);
    const gridStart = mode === "month" ? startOfWeek(firstDay) : firstDay;
    const dayCount = mode === "week"
      ? 7
      : Math.ceil((((firstDay.getDay() + 6) % 7) + new Date(anchorDate.getFullYear(), anchorDate.getMonth() + 1, 0).getDate()) / 7) * 7;
    const calendarDays = Array.from({ length: dayCount }, (_, index) => {
      const date = new Date(gridStart);
      date.setDate(gridStart.getDate() + index);
      return date;
    });
    const firstCalendarDay = calendarDays[0];
    const lastDay = calendarDays[calendarDays.length - 1];
    if (!firstCalendarDay || !lastDay) throw new Error("Periode kalender tidak memiliki hari.");
    const from = new Date(firstCalendarDay.getFullYear(), firstCalendarDay.getMonth(), firstCalendarDay.getDate());
    const to = new Date(lastDay.getFullYear(), lastDay.getMonth(), lastDay.getDate(), 23, 59, 59, 999);
    const submissionById = new Map(submissions.map((submission) => [submission.id, submission]));
    const itemMap = new Map<string, CalendarItem[]>();

    for (const task of tasks) {
      for (const occurrence of getTaskOccurrences(task, from, to)) {
        const submission = submissionById.get(getTaskSubmissionId(task.id, occurrence.cycleKey)) ?? null;
        const item: CalendarItem = {
          task,
          occurrence,
          submission,
          deadlineState: getDeadlineState(submission, occurrence.dueAt, now)
        };
        const key = localDateKey(occurrence.dueAt);
        const dayItems = itemMap.get(key) ?? [];
        dayItems.push(item);
        itemMap.set(key, dayItems);
      }
    }

    for (const dayItems of itemMap.values()) {
      dayItems.sort((left, right) => left.occurrence.dueAt.getTime() - right.occurrence.dueAt.getTime());
    }

    return {
      days: calendarDays,
      itemsByDay: itemMap,
      unscheduledCount: tasks.filter((task) => !task.dueAt).length
    };
  }, [anchorDate, mode, now, submissions, tasks]);

  const todayKey = localDateKey(now);

  function moveCalendar(direction: -1 | 1) {
    setAnchorDate((current) => {
      const next = new Date(current);
      if (mode === "month") {
        next.setDate(1);
        next.setMonth(next.getMonth() + direction);
      }
      else next.setDate(next.getDate() + direction * 7);
      return next;
    });
  }

  return (
    <section className={`task-calendar glass-panel task-calendar-${mode}`}>
      <header className="task-calendar-toolbar">
        <div className="task-calendar-navigation">
          <button type="button" className="icon-button" aria-label={t("Periode sebelumnya")} onClick={() => moveCalendar(-1)}>
            <ChevronLeft size={17} />
          </button>
          <h2>{formatCalendarHeading(anchorDate, mode, locale)}</h2>
          <button type="button" className="icon-button" aria-label={t("Periode berikutnya")} onClick={() => moveCalendar(1)}>
            <ChevronRight size={17} />
          </button>
          <button type="button" className="secondary-button compact-button" onClick={() => setAnchorDate(new Date())}>{t("Hari ini")}</button>
        </div>
        <div className="task-calendar-legend" aria-label={t("Legenda kalender")}>
          <span className="task-legend-item"><i className="legend-dot legend-high" /> {t("Prioritas tinggi")}</span>
          <span className="task-legend-item"><i className="legend-dot legend-soon" /> {t("Tenggat dekat")}</span>
          <span className="task-legend-item"><i className="legend-dot legend-overdue" /> {t("Terlambat")}</span>
        </div>
      </header>

      <div className="task-calendar-weekdays" aria-hidden="true">
        {weekDays.map((day) => <span key={day}>{day}</span>)}
      </div>
      <div className="task-calendar-grid">
        {days.map((day) => {
          const dateKey = localDateKey(day);
          const items = itemsByDay.get(dateKey) ?? [];
          const outsideMonth = mode === "month" && day.getMonth() !== anchorDate.getMonth();
          return (
            <div
              className={`task-calendar-day ${outsideMonth ? "task-calendar-day-outside" : ""} ${dateKey === todayKey ? "task-calendar-day-today" : ""}`}
              key={dateKey}
            >
              <span className="task-calendar-date">{day.getDate()}</span>
              <div className="task-calendar-day-items">
                {items.map((item) => {
                  const role = item.task.assignedToRole.trim() || "Tanpa kategori";
                  const colorClass = `task-jobdesk-${getTaskJobDeskColorIndex(role)}`;
                  const priorityClass = `priority-${item.task.priority}`;
                  const statusLabel = item.submission?.status === "pending_review" ? t("Review")
                    : item.submission?.status === "revision" ? t("Revisi")
                      : item.submission?.status === "completed" ? t("Selesai")
                        : item.deadlineState === "overdue" ? t("Terlambat")
                          : item.deadlineState === "soon" ? t("Segera")
                            : "";
                  return (
                    <button
                      type="button"
                      className={`task-calendar-item ${priorityClass} deadline-${item.deadlineState}`}
                      key={`${item.task.id}-${item.occurrence.cycleKey}`}
                      onClick={() => onSelect(item)}
                      title={`${item.task.title} · ${role} · ${t(TASK_PRIORITY_LABELS[item.task.priority])} · ${formatTime(item.occurrence.dueAt, locale)}`}
                    >
                      <span className={`task-calendar-jobdesk ${colorClass}`}>{role}</span>
                      <strong>{item.task.title}</strong>
                      <span className="task-calendar-item-meta">
                        <span><Clock3 size={11} /> {formatTime(item.occurrence.dueAt, locale)}</span>
                        <span>{t(TASK_PRIORITY_LABELS[item.task.priority])}</span>
                      </span>
                      {statusLabel && <span className={`task-calendar-state state-${item.deadlineState}`}>{statusLabel}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      {unscheduledCount > 0 && (
        <p className="task-calendar-unscheduled">
          {unscheduledCount} {t("tugas lama belum memiliki tenggat, sehingga hanya terlihat pada tampilan daftar.")}
        </p>
      )}
    </section>
  );
}
