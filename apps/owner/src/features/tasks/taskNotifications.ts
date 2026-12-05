import {
  createZohoMailComposeUrl,
  TASK_FREQUENCY_LABELS,
  TASK_PRIORITY_LABELS,
  type TaskFrequency,
  type TaskKind,
  type TaskPriority
} from "@wawancellcomp/shared";

export interface TaskEmailDetails {
  employeeEmail: string;
  employeeName: string;
  title: string;
  description: string;
  kind: TaskKind | null;
  frequency: TaskFrequency | null;
  role: string;
  priority: TaskPriority;
  dueAt: Date | null;
  revisionNote?: string;
}

function formatTaskDeadline(date: Date | null): string {
  if (!date) return "Belum diatur";
  const dateText = `${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}/${date.getFullYear()}`;
  const timeText = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" }).format(date);
  return `${dateText} ${timeText}`;
}

function getTaskKindLabel(details: TaskEmailDetails): string {
  if (details.kind === "routine" && details.frequency) {
    return `Tugas rutin (${TASK_FREQUENCY_LABELS[details.frequency]})`;
  }
  if (details.kind === "meeting") return "Rapat";
  if (details.kind === "adHoc") return "Tugas Langsung";
  return "Tugas";
}

function getTaskDocumentLines(details: TaskEmailDetails): Array<[string, string]> {
  return [
    ["Nama karyawan", details.employeeName],
    ["Email", details.employeeEmail],
    ["Jabatan / job desk", details.role || "Belum diatur"],
    ["Jenis tugas", getTaskKindLabel(details)],
    ["Prioritas", TASK_PRIORITY_LABELS[details.priority]],
    ["Tenggat", formatTaskDeadline(details.dueAt)],
    ["Instruksi", details.description.trim() || "Tidak ada instruksi tambahan."],
    ...(details.revisionNote ? [["Catatan revisi", details.revisionNote] as [string, string]] : [])
  ];
}

export function createTaskEmailDraft(details: TaskEmailDetails): { subject: string; body: string; url: string } {
  const subjectPrefix = details.revisionNote ? "Revisi tugas" : "Rincian tugas";
  const subject = `${subjectPrefix}: ${details.title}`;
  const body = [
    `Halo ${details.employeeName || "Karyawan"},`,
    "",
    details.revisionNote
      ? "Mohon perbaiki tugas berikut sesuai catatan revisi:"
      : "Berikut rincian tugas yang diberikan:",
    "",
    `Nama tugas: ${details.title}`,
    ...getTaskDocumentLines(details).map(([label, value]) => `${label}: ${value}`),
    "",
    "PDF rincian tugas dapat diunduh dari aplikasi lalu dilampirkan pada email ini.",
    "",
    "Terima kasih."
  ].join("\n");
  return {
    subject,
    body,
    url: createZohoMailComposeUrl(details.employeeEmail, subject, body)
  };
}

export async function downloadTaskPdf(details: TaskEmailDetails): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF();
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 18;
  const contentWidth = pageWidth - margin * 2;
  let cursorY = 22;

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(18);
  pdf.text("WAWANCELLCOMP", margin, cursorY);
  cursorY += 9;
  pdf.setFontSize(13);
  pdf.text("RINCIAN TUGAS KARYAWAN", margin, cursorY);
  cursorY += 10;
  pdf.setDrawColor(210, 216, 225);
  pdf.line(margin, cursorY, pageWidth - margin, cursorY);
  cursorY += 10;

  const addParagraph = (label: string, value: string) => {
    const text = `${label}: ${value}`;
    const lines = pdf.splitTextToSize(text, contentWidth);
    const lineHeight = 6;
    if (cursorY + lines.length * lineHeight > pageHeight - margin) {
      pdf.addPage();
      cursorY = margin;
    }
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(11);
    pdf.text(lines, margin, cursorY);
    cursorY += lines.length * lineHeight + 4;
  };

  addParagraph("Nama tugas", details.title);
  getTaskDocumentLines(details).forEach(([label, value]) => addParagraph(label, value));
  addParagraph("Dibuat pada", formatTaskDeadline(new Date()));
  const filename = details.title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60) || "tugas";
  pdf.save(`Rincian-Tugas-${filename}.pdf`);
}

export function getWhatsAppTaskLink(phone: string, message: string): string | null {
  const digits = phone.replace(/\D/g, "");
  const normalizedPhone = digits.startsWith("0") ? `62${digits.slice(1)}` : digits;
  if (!normalizedPhone) return null;
  return `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(message)}`;
}
