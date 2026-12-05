import {
  collection,
  doc,
  serverTimestamp,
  writeBatch,
  type DocumentReference,
  type Firestore,
  type Transaction,
  type WriteBatch
} from "firebase/firestore";

export type AuditAction =
  | "created"
  | "updated"
  | "deleted"
  | "payment_recorded"
  | "status_changed"
  | "stock_adjusted"
  | "received"
  | "submitted"
  | "reviewed"
  | "permissions_updated"
  | "backup_exported"
  | "backup_restored";

export type AuditEntity =
  | "cashEntry"
  | "inventory"
  | "service"
  | "customerOrder"
  | "purchaseOrder"
  | "invoice"
  | "user"
  | "task"
  | "taskSubmission"
  | "attendance"
  | "backup";

export interface AuditEventInput {
  actorUid: string;
  action: AuditAction;
  entity: AuditEntity;
  entityId: string;
}

export interface AuditEvent extends AuditEventInput {
  id: string;
  occurredAt?: unknown;
}

export function createAuditEventReference(database: Firestore): DocumentReference {
  return doc(collection(database, "auditEvents"));
}

function eventPayload(event: AuditEventInput) {
  return { ...event, occurredAt: serverTimestamp() };
}

export function appendAuditEventToTransaction(
  transaction: Transaction,
  database: Firestore,
  event: AuditEventInput,
  reference = createAuditEventReference(database)
): DocumentReference {
  transaction.set(reference, eventPayload(event));
  return reference;
}

export function appendAuditEventToBatch(
  batch: WriteBatch,
  database: Firestore,
  event: AuditEventInput,
  reference = createAuditEventReference(database)
): DocumentReference {
  batch.set(reference, eventPayload(event));
  return reference;
}

export async function recordAuditEvent(database: Firestore, event: AuditEventInput): Promise<void> {
  const batch = writeBatch(database);
  appendAuditEventToBatch(batch, database, event);
  await batch.commit();
}
