import {
  get,
  limitToLast,
  orderByChild,
  query,
  ref,
  update
} from "firebase/database";
import {
  doc,
  runTransaction,
  serverTimestamp
} from "firebase/firestore";
import { db, rtdb } from "../../firebase";
import { createCustomerOrder } from "../operations/transactions";

export const RTDB_TICKETS_PATH = "wawancellcomp/tickets";
export const DEFAULT_WEB_TICKET_LIMIT = 50;

export const WEB_TICKET_STATUS_OPTIONS = [
  "Diterima",
  "Dicek Teknisi",
  "Diproses",
  "Siap Diambil",
  "Selesai",
  "Dibatalkan"
] as const;

export type WebTicketErpTarget = "services" | "customerOrders";

export interface WebTicketItem {
  name: string;
  qty: number;
  price: number;
}

export interface WebTicket {
  ticketCode: string;
  orderKind: string;
  name: string;
  phone: string;
  phoneNormalized: string;
  subject: string;
  category: string;
  schedule: string;
  delivery: string;
  deliveryMethod: string;
  pickupAddress: string;
  pickupDistanceKm: number;
  shippingCost: number;
  notes: string;
  items: WebTicketItem[];
  subtotal: number;
  total: number;
  attachmentUrl: string;
  attachmentName: string;
  status: string;
  adminNote: string;
  estimatedCost: string;
  createdAt: string;
  erpSyncedAt: string;
  erpTarget: WebTicketErpTarget | "";
  erpDocId: string;
  erpSyncedBy: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function asNumber(value: unknown): number {
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) ? num : 0;
}

export function parseRupiahAmount(value: string | number | undefined): number {
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
  }
  const digits = String(value ?? "").replace(/\D/g, "");
  if (!digits) return 0;
  const parsed = Number(digits);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 0;
}

export function formatRupiahId(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0
  }).format(Math.max(0, Math.round(amount)));
}

function normalizeTicketItems(raw: unknown): WebTicketItem[] {
  const list = Array.isArray(raw) ? raw : isRecord(raw) ? Object.values(raw) : [];
  const items: WebTicketItem[] = [];
  for (const entry of list) {
    if (!isRecord(entry)) continue;
    const name = asString(entry.name);
    if (!name) continue;
    items.push({
      name,
      qty: Math.max(1, Math.round(asNumber(entry.qty) || 1)),
      price: Math.max(0, Math.round(asNumber(entry.price)))
    });
  }
  return items;
}

function normalizeWebTicket(key: string, raw: unknown): WebTicket | null {
  if (!isRecord(raw)) return null;
  const ticketCode = asString(raw.ticketCode) || key;
  if (!ticketCode) return null;

  const targetRaw = asString(raw.erpTarget);
  const erpTarget: WebTicketErpTarget | "" =
    targetRaw === "services" || targetRaw === "customerOrders" ? targetRaw : "";

  return {
    ticketCode,
    orderKind: asString(raw.orderKind) || "Order Web",
    name: asString(raw.name) || "Pelanggan Web",
    phone: asString(raw.phone),
    phoneNormalized: asString(raw.phoneNormalized),
    subject: asString(raw.subject),
    category: asString(raw.category),
    schedule: asString(raw.schedule),
    delivery: asString(raw.delivery),
    deliveryMethod: asString(raw.deliveryMethod),
    pickupAddress: asString(raw.pickupAddress),
    pickupDistanceKm: Math.max(0, asNumber(raw.pickupDistanceKm)),
    shippingCost: Math.max(0, Math.round(asNumber(raw.shippingCost))),
    notes: asString(raw.notes),
    items: normalizeTicketItems(raw.items),
    subtotal: Math.max(0, Math.round(asNumber(raw.subtotal))),
    total: Math.max(0, Math.round(asNumber(raw.total))),
    attachmentUrl: asString(raw.attachmentUrl),
    attachmentName: asString(raw.attachmentName),
    status: asString(raw.status) || "Diterima",
    adminNote: asString(raw.adminNote),
    estimatedCost: asString(raw.estimatedCost),
    createdAt: asString(raw.createdAt),
    erpSyncedAt: asString(raw.erpSyncedAt),
    erpTarget,
    erpDocId: asString(raw.erpDocId),
    erpSyncedBy: asString(raw.erpSyncedBy)
  };
}

export function isServiceWebTicket(ticket: WebTicket): boolean {
  const kind = ticket.orderKind.toLowerCase();
  return kind.includes("service") || kind.includes("servis");
}

function safeErpDocId(ticketCode: string): string {
  const cleaned = ticketCode.trim().replace(/[^a-zA-Z0-9_-]/g, "_");
  return `web_${cleaned || Date.now()}`;
}

export async function fetchWebTickets(limit = DEFAULT_WEB_TICKET_LIMIT): Promise<WebTicket[]> {
  if (!rtdb) {
    throw new Error("Realtime Database belum dikonfigurasi. Periksa VITE_FIREBASE_DATABASE_URL.");
  }

  const ticketsRef = ref(rtdb, RTDB_TICKETS_PATH);
  let snapshot;
  try {
    snapshot = await get(query(ticketsRef, orderByChild("createdAt"), limitToLast(limit)));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.toLowerCase().includes("index not defined")) {
      snapshot = await get(query(ticketsRef, limitToLast(limit)));
    } else {
      throw error;
    }
  }

  if (!snapshot.exists()) return [];

  const rawMap = snapshot.val();
  if (!isRecord(rawMap)) return [];

  const tickets: WebTicket[] = [];
  for (const [key, value] of Object.entries(rawMap)) {
    const normalized = normalizeWebTicket(key, value);
    if (normalized) tickets.push(normalized);
  }

  tickets.sort((a, b) => {
    const dateCompare = b.createdAt.localeCompare(a.createdAt);
    return dateCompare !== 0 ? dateCompare : b.ticketCode.localeCompare(a.ticketCode);
  });

  return tickets;
}

export interface AcceptToServiceInput {
  actorUid: string;
  actorName: string;
  totalCost: number;
  adminNote?: string;
}

export async function acceptWebTicketToService(
  ticket: WebTicket,
  input: AcceptToServiceInput
): Promise<{ docId: string; alreadyExisted: boolean }> {
  if (!db) throw new Error("Firestore belum dikonfigurasi.");
  if (!rtdb) throw new Error("Realtime Database belum dikonfigurasi.");

  const totalCost = Math.max(0, Math.round(input.totalCost));
  if (!Number.isSafeInteger(totalCost) || totalCost < 0) {
    throw new Error("Estimasi biaya servis tidak valid.");
  }

  const docId = safeErpDocId(ticket.ticketCode);
  const serviceRef = doc(db, "services", docId);

  const complaintParts = [
    `[Web ${ticket.ticketCode}]`,
    ticket.category ? `Kategori: ${ticket.category}` : "",
    ticket.schedule && ticket.schedule !== "-" ? `Jadwal: ${ticket.schedule}` : "",
    ticket.notes ? `Keluhan: ${ticket.notes}` : "",
    ticket.attachmentUrl ? `Lampiran: ${ticket.attachmentUrl}` : ""
  ].filter(Boolean);

  const customerName = (ticket.name.trim() || "Pelanggan Web").slice(0, 100);
  const customerPhone = ticket.phone.trim().slice(0, 30);
  const device = (ticket.subject || ticket.category || "Perangkat Servis Web").trim().slice(0, 120);
  const complaint = (complaintParts.join(" · ") || `Tiket web ${ticket.ticketCode}`).slice(0, 1000);

  let alreadyExisted = false;
  await runTransaction(db, async (transaction) => {
    const existing = await transaction.get(serviceRef);
    if (existing.exists()) {
      alreadyExisted = true;
      return;
    }

    transaction.set(serviceRef, {
      customerName,
      customerPhone,
      device,
      complaint,
      status: "queued",
      totalCost,
      paidAmount: 0,
      createdBy: input.actorUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  });

  const nextNote = input.adminNote?.trim() || ticket.adminNote || "Tiket diterima ke antrean servis ERP.";
  const nextStatus = ticket.status === "Diterima" ? "Diproses" : ticket.status;
  const nextEstimated = totalCost > 0 ? formatRupiahId(totalCost) : ticket.estimatedCost;

  await update(ref(rtdb, `${RTDB_TICKETS_PATH}/${ticket.ticketCode}`), {
    status: nextStatus,
    adminNote: nextNote.slice(0, 500),
    estimatedCost: nextEstimated,
    erpSyncedAt: new Date().toISOString(),
    erpTarget: "services",
    erpDocId: docId,
    erpSyncedBy: input.actorName.trim().slice(0, 100)
  });

  return { docId, alreadyExisted };
}

export interface AcceptToOrderInput {
  actorUid: string;
  actorName: string;
  unitPrice: number;
  adminNote?: string;
}

export async function acceptWebTicketToCustomerOrder(
  ticket: WebTicket,
  input: AcceptToOrderInput
): Promise<{ docId: string; alreadyExisted: boolean }> {
  if (!db) throw new Error("Firestore belum dikonfigurasi.");
  if (!rtdb) throw new Error("Realtime Database belum dikonfigurasi.");

  const unitPrice = Math.round(input.unitPrice);
  if (!Number.isSafeInteger(unitPrice) || unitPrice <= 0) {
    throw new Error("Isi estimasi harga (lebih dari Rp 0) sebelum menerima ke Order Pesanan.");
  }

  const docId = safeErpDocId(ticket.ticketCode);
  const orderRef = doc(db, "customerOrders", docId);

  let alreadyExisted = false;
  await runTransaction(db, async (transaction) => {
    const existing = await transaction.get(orderRef);
    if (existing.exists()) alreadyExisted = true;
  });

  if (!alreadyExisted) {
    const customerName = (ticket.name.trim() || "Pelanggan Web").slice(0, 100);
    const customerPhone = ticket.phone.trim().slice(0, 30);
    const labelBase = ticket.subject || ticket.category || ticket.orderKind || "Pesanan Web";
    const productName = `[${ticket.ticketCode}] ${labelBase}`.trim().slice(0, 120);

    await createCustomerOrder(db, {
      id: docId,
      initialPaymentId: `web_init_${docId}`,
      actorUid: input.actorUid,
      customerName,
      customerPhone,
      productName,
      quantity: 1,
      unitPrice,
      stockMode: "specialOrder",
      inventoryId: null,
      downPayment: 0
    });
  }

  const nextNote = input.adminNote?.trim() || ticket.adminNote || "Pesanan diterima ke modul Order Pesanan ERP.";
  const nextStatus = ticket.status === "Diterima" ? "Diproses" : ticket.status;

  await update(ref(rtdb, `${RTDB_TICKETS_PATH}/${ticket.ticketCode}`), {
    status: nextStatus,
    adminNote: nextNote.slice(0, 500),
    estimatedCost: formatRupiahId(unitPrice),
    erpSyncedAt: new Date().toISOString(),
    erpTarget: "customerOrders",
    erpDocId: docId,
    erpSyncedBy: input.actorName.trim().slice(0, 100)
  });

  return { docId, alreadyExisted };
}

export interface UpdateTicketTrackingInput {
  status: string;
  adminNote: string;
  estimatedCost?: string;
}

export async function updateWebTicketTracking(
  ticketCode: string,
  input: UpdateTicketTrackingInput
): Promise<void> {
  if (!rtdb) throw new Error("Realtime Database belum dikonfigurasi.");

  const patch: Record<string, unknown> = {
    status: input.status.trim() || "Diterima",
    adminNote: input.adminNote.trim().slice(0, 500)
  };
  if (typeof input.estimatedCost === "string") {
    patch.estimatedCost = input.estimatedCost.trim().slice(0, 60);
  }

  await update(ref(rtdb, `${RTDB_TICKETS_PATH}/${ticketCode}`), patch);
}
