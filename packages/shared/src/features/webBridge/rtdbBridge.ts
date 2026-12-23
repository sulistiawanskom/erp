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
export const RTDB_PHOTOBOOTH_PATH = "pendaftaran";
export const RTDB_PHOTOBOOTH_PACKAGES_PATH = "settings/paket";
export const DEFAULT_WEB_TICKET_LIMIT = 50;
export const DEFAULT_PHOTOBOOTH_LIMIT = 50;

export const WEB_TICKET_STATUS_OPTIONS = [
  "Diterima",
  "Dicek Teknisi",
  "Diproses",
  "Siap Diambil",
  "Selesai",
  "Dibatalkan"
] as const;

export const PHOTOBOOTH_STATUS_OPTIONS = [
  "Menunggu",
  "Diterima",
  "Dipanggil",
  "Selesai",
  "Ditolak",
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

export interface PhotoboothBooking {
  id: string;
  antrean: string;
  nama: string;
  nohp: string;
  email: string;
  ig: string;
  lomba: boolean;
  paket: string;
  waktu: string;
  voucher: string;
  status: string;
  tipe: string;
  timestamp: number;
  tambahOrang: number;
  tambahCetak: number;
  ukuranCetak: string;
  pesanAdmin: string;
  acceptedDeviceId: string;
  boothOpenedAt: number;
  completedAt: number;
  packagePrice: number;
  erpEstimatedPrice: number;
  erpSyncedAt: string;
  erpTarget: WebTicketErpTarget | "";
  erpDocId: string;
  erpSyncedBy: string;
}

function asBoolean(value: unknown): boolean {
  return value === true || value === "true";
}

function normalizePhotoboothPhone(rawPhone: string): string {
  const cleaned = rawPhone.trim();
  if (!cleaned || /^0+$/.test(cleaned)) return "";
  return cleaned.slice(0, 30);
}

function safePhotoboothErpDocId(bookingId: string): string {
  const cleaned = bookingId.trim().replace(/[^a-zA-Z0-9_-]/g, "_");
  return `pb_${cleaned || Date.now()}`;
}

async function fetchPhotoboothPackagePrices(): Promise<Map<string, number>> {
  const prices = new Map<string, number>();
  if (!rtdb) return prices;
  try {
    const snap = await get(ref(rtdb, RTDB_PHOTOBOOTH_PACKAGES_PATH));
    if (!snap.exists()) return prices;
    const rawMap = snap.val();
    if (!isRecord(rawMap)) return prices;
    for (const entry of Object.values(rawMap)) {
      if (!isRecord(entry)) continue;
      const nama = asString(entry.nama);
      const harga = Math.max(0, Math.round(asNumber(entry.harga)));
      if (nama && harga > 0) {
        prices.set(nama.toLowerCase(), harga);
      }
    }
  } catch {
    // Non-fatal: admin can still enter price manually if settings/paket is unavailable.
  }
  return prices;
}

function normalizePhotoboothBooking(
  key: string,
  raw: unknown,
  packagePrices: Map<string, number>
): PhotoboothBooking | null {
  if (!isRecord(raw)) return null;
  const id = key.trim();
  if (!id) return null;

  const paket = asString(raw.paket) || "Paket Photobooth";
  const targetRaw = asString(raw.erpTarget);
  const erpTarget: WebTicketErpTarget | "" =
    targetRaw === "services" || targetRaw === "customerOrders" ? targetRaw : "";
  const packagePrice = packagePrices.get(paket.toLowerCase()) ?? 0;

  return {
    id,
    antrean: asString(raw.antrean) || id.slice(-6).toUpperCase(),
    nama: asString(raw.nama) || "Pelanggan Photobooth",
    nohp: asString(raw.nohp),
    email: asString(raw.email),
    ig: asString(raw.ig),
    lomba: asBoolean(raw.lomba),
    paket,
    waktu: asString(raw.waktu),
    voucher: asString(raw.voucher),
    status: asString(raw.status) || "Menunggu",
    tipe: asString(raw.tipe) || "Mandiri",
    timestamp: Math.max(0, Math.round(asNumber(raw.timestamp))),
    tambahOrang: Math.max(0, Math.round(asNumber(raw.tambahOrang))),
    tambahCetak: Math.max(0, Math.round(asNumber(raw.tambahCetak))),
    ukuranCetak: asString(raw.ukuranCetak) || "2R",
    pesanAdmin: asString(raw.pesanAdmin),
    acceptedDeviceId: asString(raw.acceptedDeviceId),
    boothOpenedAt: Math.max(0, Math.round(asNumber(raw.boothOpenedAt))),
    completedAt: Math.max(0, Math.round(asNumber(raw.completedAt))),
    packagePrice,
    erpEstimatedPrice: Math.max(0, Math.round(asNumber(raw.erpEstimatedPrice))),
    erpSyncedAt: asString(raw.erpSyncedAt),
    erpTarget,
    erpDocId: asString(raw.erpDocId),
    erpSyncedBy: asString(raw.erpSyncedBy)
  };
}

export function isActivePhotoboothStatus(status: string): boolean {
  const lowered = status.toLowerCase();
  return lowered === "menunggu" || lowered === "diterima" || lowered === "dipanggil";
}

export async function fetchPhotoboothBookings(
  limit = DEFAULT_PHOTOBOOTH_LIMIT
): Promise<PhotoboothBooking[]> {
  if (!rtdb) {
    throw new Error("Realtime Database belum dikonfigurasi. Periksa VITE_FIREBASE_DATABASE_URL.");
  }

  const pendaftaranRef = ref(rtdb, RTDB_PHOTOBOOTH_PATH);
  const [snapshot, packagePrices] = await Promise.all([
    get(query(pendaftaranRef, limitToLast(limit))),
    fetchPhotoboothPackagePrices()
  ]);

  if (!snapshot.exists()) return [];

  const rawMap = snapshot.val();
  if (!isRecord(rawMap)) return [];

  const bookings: PhotoboothBooking[] = [];
  for (const [key, value] of Object.entries(rawMap)) {
    const normalized = normalizePhotoboothBooking(key, value, packagePrices);
    if (normalized) bookings.push(normalized);
  }

  bookings.sort((a, b) => {
    if (b.timestamp !== a.timestamp) return b.timestamp - a.timestamp;
    const scheduleCompare = b.waktu.localeCompare(a.waktu);
    if (scheduleCompare !== 0) return scheduleCompare;
    return b.id.localeCompare(a.id);
  });

  return bookings;
}

export interface AcceptPhotoboothToOrderInput {
  actorUid: string;
  actorName: string;
  unitPrice: number;
  pesanAdmin?: string;
}

export async function acceptPhotoboothBookingToCustomerOrder(
  booking: PhotoboothBooking,
  input: AcceptPhotoboothToOrderInput
): Promise<{ docId: string; alreadyExisted: boolean }> {
  if (!db) throw new Error("Firestore belum dikonfigurasi.");
  if (!rtdb) throw new Error("Realtime Database belum dikonfigurasi.");

  const unitPrice = Math.round(input.unitPrice);
  if (!Number.isSafeInteger(unitPrice) || unitPrice <= 0) {
    throw new Error("Isi estimasi harga Photobooth (lebih dari Rp 0) sebelum menerima ke Order Pesanan.");
  }

  const docId = safePhotoboothErpDocId(booking.id);
  const orderRef = doc(db, "customerOrders", docId);

  let alreadyExisted = false;
  await runTransaction(db, async (transaction) => {
    const existing = await transaction.get(orderRef);
    if (existing.exists()) alreadyExisted = true;
  });

  if (!alreadyExisted) {
    const customerName = (booking.nama.trim() || "Pelanggan Photobooth").slice(0, 100);
    const customerPhone = normalizePhotoboothPhone(booking.nohp);
    const addonParts: string[] = [];
    if (booking.ukuranCetak && booking.ukuranCetak !== "2R") addonParts.push(booking.ukuranCetak);
    if (booking.tambahOrang > 0) addonParts.push(`+${booking.tambahOrang} org`);
    if (booking.tambahCetak > 0) addonParts.push(`+${booking.tambahCetak} cetak`);
    if (booking.voucher) addonParts.push(`Voucher ${booking.voucher}`);
    const addonSuffix = addonParts.length > 0 ? ` (${addonParts.join(", ")})` : "";
    const productName = `[PB ${booking.antrean}] ${booking.paket}${addonSuffix}`.trim().slice(0, 120);

    await createCustomerOrder(db, {
      id: docId,
      initialPaymentId: `pb_init_${docId}`,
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

  const nextNote = input.pesanAdmin?.trim() ?? booking.pesanAdmin;
  const nextStatus = booking.status === "Menunggu" ? "Diterima" : booking.status;

  await update(ref(rtdb, `${RTDB_PHOTOBOOTH_PATH}/${booking.id}`), {
    status: nextStatus,
    ...(nextNote ? { pesanAdmin: nextNote.slice(0, 500) } : {}),
    erpSyncedAt: new Date().toISOString(),
    erpTarget: "customerOrders",
    erpDocId: docId,
    erpSyncedBy: input.actorName.trim().slice(0, 100),
    erpEstimatedPrice: unitPrice
  });

  return { docId, alreadyExisted };
}

export interface UpdatePhotoboothStatusInput {
  status: string;
  pesanAdmin: string;
}

export async function updatePhotoboothBookingStatus(
  bookingId: string,
  input: UpdatePhotoboothStatusInput
): Promise<void> {
  if (!rtdb) throw new Error("Realtime Database belum dikonfigurasi.");

  const nextStatus = input.status.trim() || "Menunggu";
  const patch: Record<string, unknown> = {
    status: nextStatus,
    pesanAdmin: input.pesanAdmin.trim().slice(0, 500)
  };

  if (nextStatus === "Selesai") {
    patch.completedAt = Date.now();
  }

  await update(ref(rtdb, `${RTDB_PHOTOBOOTH_PATH}/${bookingId}`), patch);
}
