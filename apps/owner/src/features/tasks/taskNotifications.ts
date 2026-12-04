import emailjs from "@emailjs/browser";

interface TaskNotification {
  email: string;
  name: string;
  subject: string;
  message: string;
  title: string;
  details: string;
  notificationType: "adHocTask" | "revision";
}

export async function sendTaskNotificationEmail(notification: TaskNotification): Promise<void> {
  const serviceId = import.meta.env.VITE_EMAILJS_SERVICE_ID;
  const templateId = import.meta.env.VITE_EMAILJS_TEMPLATE_ID;
  const publicKey = import.meta.env.VITE_EMAILJS_PUBLIC_KEY;
  if (!serviceId || !templateId || !publicKey || [serviceId, templateId, publicKey].some((value) => value.startsWith("your_"))) {
    throw new Error("Konfigurasi EmailJS belum lengkap. Isi service ID, template ID, dan public key di .env.local.");
  }
  if (!notification.email.trim()) {
    throw new Error("Email karyawan belum tersedia pada profilnya.");
  }
  await emailjs.send(serviceId, templateId, {
    to_email: notification.email,
    to_name: notification.name,
    subject: notification.subject,
    message: notification.message,
    task_title: notification.title,
    task_details: notification.details,
    notification_type: notification.notificationType
  }, { publicKey });
}

export function getWhatsAppTaskLink(phone: string, message: string): string | null {
  const digits = phone.replace(/\D/g, "");
  const normalizedPhone = digits.startsWith("0") ? `62${digits.slice(1)}` : digits;
  if (!normalizedPhone) return null;
  return `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(message)}`;
}
