import { doc, runTransaction, serverTimestamp, writeBatch } from "firebase/firestore";
import {
  appendAuditEventToBatch,
  appendAuditEventToTransaction,
  createAuditEventReference,
  db
} from "@wawancellcomp/shared";

export interface InvoiceItem {
  desc: string;
  qty: number;
  unit: string;
  price: number;
  total: number;
}

export interface InvoiceRecord {
  invoiceNo: string;
  date: string;
  status: "Lunas" | "DP / Tempo";
  signer: string;
  services: string[];
  customer: {
    name: string;
    address: string;
    phone: string;
  };
  items: InvoiceItem[];
  subtotal: number;
  discount: number;
  dp: number;
  grandTotal: number;
  notes: string;
  updatedAt?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function boundedString(value: unknown, maximum: number): string | null {
  return typeof value === "string" && value.length <= maximum ? value : null;
}

function finiteAmount(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1_000_000_000_000
    ? value
    : null;
}

export function normalizeInvoiceRecord(value: unknown): InvoiceRecord | null {
  if (!isRecord(value) || typeof value.invoiceNo !== "string") return null;
  const invoiceNo = value.invoiceNo.trim();
  if (!invoiceNo || invoiceNo.length > 100) return null;

  const date = boundedString(value.date, 10);
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  if (value.status !== "Lunas" && value.status !== "DP / Tempo") return null;
  if (!isRecord(value.customer) || !Array.isArray(value.items) || value.items.length > 100) return null;
  if (!Array.isArray(value.services) || value.services.length > 10) return null;

  const customerName = boundedString(value.customer.name, 120);
  const customerAddress = boundedString(value.customer.address, 500);
  const customerPhone = boundedString(value.customer.phone, 40);
  const signer = boundedString(value.signer, 120);
  const notes = boundedString(value.notes, 2000);
  const updatedAt = typeof value.updatedAt === "string" ? value.updatedAt : undefined;
  if (
    customerName === null
    || customerAddress === null
    || customerPhone === null
    || signer === null
    || notes === null
    || (updatedAt !== undefined && updatedAt.length > 40)
    || value.services.some((service) => typeof service !== "string" || service.length > 40)
  ) return null;

  const items: InvoiceItem[] = [];
  for (const rawItem of value.items) {
    if (!isRecord(rawItem)) return null;
    const desc = boundedString(rawItem.desc, 300);
    const unit = boundedString(rawItem.unit, 40);
    const qty = finiteAmount(rawItem.qty);
    const price = finiteAmount(rawItem.price);
    const total = finiteAmount(rawItem.total);
    if (desc === null || unit === null || qty === null || price === null || total === null) return null;
    items.push({ desc, qty, unit, price, total });
  }

  const subtotal = finiteAmount(value.subtotal);
  const discount = finiteAmount(value.discount);
  const dp = finiteAmount(value.dp);
  const grandTotal = finiteAmount(value.grandTotal);
  if (subtotal === null || discount === null || dp === null || grandTotal === null) return null;

  return {
    invoiceNo,
    date,
    status: value.status,
    signer,
    services: value.services as string[],
    customer: { name: customerName, address: customerAddress, phone: customerPhone },
    items,
    subtotal,
    discount,
    dp,
    grandTotal,
    notes,
    updatedAt
  };
}

function invoiceReference(invoiceNo: string) {
  if (!db) throw new Error("Firebase belum dikonfigurasi.");
  return { firestore: db, reference: doc(db, "invoices", encodeURIComponent(invoiceNo)) };
}

export async function saveInvoiceRecord(invoice: InvoiceRecord, actorUid: string): Promise<boolean> {
  const { firestore, reference } = invoiceReference(invoice.invoiceNo);
  const auditReference = createAuditEventReference(firestore);
  return runTransaction(firestore, async (transaction) => {
    const existing = await transaction.get(reference);
    const previous = existing.data();
    const now = serverTimestamp();
    transaction.set(reference, {
      ...invoice,
      createdBy: existing.exists() ? previous?.createdBy : actorUid,
      createdAt: existing.exists() ? previous?.createdAt : now,
      updatedBy: actorUid,
      updatedAt: now
    });
    appendAuditEventToTransaction(transaction, firestore, {
      actorUid,
      action: existing.exists() ? "updated" : "created",
      entity: "invoice",
      entityId: invoice.invoiceNo
    }, auditReference);
    return !existing.exists();
  });
}

export async function importMissingInvoiceRecord(invoice: InvoiceRecord, actorUid: string): Promise<boolean> {
  const { firestore, reference } = invoiceReference(invoice.invoiceNo);
  const auditReference = createAuditEventReference(firestore);
  return runTransaction(firestore, async (transaction) => {
    const existing = await transaction.get(reference);
    if (existing.exists()) return false;
    const now = serverTimestamp();
    transaction.set(reference, {
      ...invoice,
      createdBy: actorUid,
      createdAt: now,
      updatedBy: actorUid,
      updatedAt: now
    });
    appendAuditEventToTransaction(transaction, firestore, {
      actorUid,
      action: "created",
      entity: "invoice",
      entityId: invoice.invoiceNo
    }, auditReference);
    return true;
  });
}

export async function deleteInvoiceRecord(invoiceNo: string, actorUid: string): Promise<void> {
  const { firestore, reference } = invoiceReference(invoiceNo);
  const batch = writeBatch(firestore);
  batch.delete(reference);
  appendAuditEventToBatch(batch, firestore, {
    actorUid,
    action: "deleted",
    entity: "invoice",
    entityId: invoiceNo
  });
  await batch.commit();
}
