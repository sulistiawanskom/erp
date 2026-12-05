import {
  Timestamp,
  collection,
  doc,
  getDocs,
  runTransaction,
  serverTimestamp,
  type DocumentData,
  type Firestore
} from "firebase/firestore";
import { appendAuditEventToTransaction } from "./audit";

export const FIRESTORE_BACKUP_FORMAT = "wawancellcomp-firestore-backup";
export const FIRESTORE_BACKUP_VERSION = 1;
export const BACKUP_COLLECTIONS = [
  "users",
  "settings",
  "attendance",
  "tasks",
  "taskSubmissions",
  "cashEntries",
  "cashSummary",
  "inventory",
  "services",
  "customerOrders",
  "purchaseOrders",
  "invoices",
  "auditEvents"
] as const;

type BackupCollection = typeof BACKUP_COLLECTIONS[number];

export interface BackupDocument {
  id: string;
  data: Record<string, unknown>;
}

export interface FirestoreBackup {
  format: typeof FIRESTORE_BACKUP_FORMAT;
  version: typeof FIRESTORE_BACKUP_VERSION;
  projectId: string;
  exportedAt: string;
  collections: Record<BackupCollection, BackupDocument[]>;
}

export interface BackupRestoreResult {
  restored: number;
  skipped: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function serializeValue(value: unknown): unknown {
  if (value instanceof Timestamp) {
    return { $wawancellcomp: "timestamp", seconds: value.seconds, nanoseconds: value.nanoseconds };
  }
  if (value instanceof Date) {
    return { $wawancellcomp: "timestamp", seconds: Math.floor(value.getTime() / 1000), nanoseconds: 0 };
  }
  if (Array.isArray(value)) return value.map(serializeValue);
  if (isRecord(value)) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, serializeValue(item)]));
  }
  if (typeof value === "undefined" || typeof value === "function" || typeof value === "symbol") {
    throw new Error("Cadangan berisi nilai yang tidak dapat disimpan sebagai JSON.");
  }
  return value;
}

function deserializeValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(deserializeValue);
  if (!isRecord(value)) return value;
  if (
    value.$wawancellcomp === "timestamp"
    && typeof value.seconds === "number"
    && typeof value.nanoseconds === "number"
    && Number.isInteger(value.seconds)
    && Number.isInteger(value.nanoseconds)
  ) {
    return new Timestamp(value.seconds, value.nanoseconds);
  }
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, deserializeValue(item)]));
}

export async function createFirestoreBackup(
  database: Firestore,
  projectId: string
): Promise<FirestoreBackup> {
  const collections = {} as Record<BackupCollection, BackupDocument[]>;
  for (const collectionName of BACKUP_COLLECTIONS) {
    const snapshot = await getDocs(collection(database, collectionName));
    collections[collectionName] = snapshot.docs
      .map((document) => ({
        id: document.id,
        data: serializeValue(document.data()) as Record<string, unknown>
      }))
      .sort((left, right) => left.id.localeCompare(right.id));
  }
  return {
    format: FIRESTORE_BACKUP_FORMAT,
    version: FIRESTORE_BACKUP_VERSION,
    projectId,
    exportedAt: new Date().toISOString(),
    collections
  };
}

export function parseFirestoreBackup(value: unknown, projectId: string): FirestoreBackup {
  if (
    !isRecord(value)
    || value.format !== FIRESTORE_BACKUP_FORMAT
    || value.version !== FIRESTORE_BACKUP_VERSION
    || value.projectId !== projectId
    || typeof value.exportedAt !== "string"
    || Number.isNaN(Date.parse(value.exportedAt))
    || !isRecord(value.collections)
  ) {
    throw new Error("File bukan cadangan Wawancellcomp yang valid untuk proyek Firebase ini.");
  }

  const collections = {} as Record<BackupCollection, BackupDocument[]>;
  for (const collectionName of BACKUP_COLLECTIONS) {
    const records = value.collections[collectionName];
    if (!Array.isArray(records)) throw new Error(`Cadangan tidak memiliki koleksi ${collectionName}.`);
    const ids = new Set<string>();
    collections[collectionName] = records.map((record, index) => {
      if (
        !isRecord(record)
        || typeof record.id !== "string"
        || !record.id.trim()
        || record.id.includes("/")
        || !isRecord(record.data)
      ) {
        throw new Error(`Dokumen ke-${index + 1} pada ${collectionName} tidak valid.`);
      }
      if (ids.has(record.id)) {
        throw new Error(`ID dokumen ${record.id} muncul lebih dari sekali pada ${collectionName}.`);
      }
      ids.add(record.id);
      return {
        id: record.id,
        data: deserializeValue(record.data) as DocumentData
      };
    });
  }

  return {
    format: FIRESTORE_BACKUP_FORMAT,
    version: FIRESTORE_BACKUP_VERSION,
    projectId,
    exportedAt: value.exportedAt,
    collections
  };
}

export async function restoreMissingFirestoreDocuments(
  database: Firestore,
  backup: FirestoreBackup,
  actorUid: string
): Promise<BackupRestoreResult> {
  let restored = 0;
  let skipped = 0;

  for (const collectionName of BACKUP_COLLECTIONS) {
    const records = backup.collections[collectionName];
    for (let offset = 0; offset < records.length; offset += 20) {
      const chunk = records.slice(offset, offset + 20);
      const restoredInChunk = await runTransaction(database, async (transaction) => {
        const candidates = chunk.map((record) => ({
          record,
          reference: doc(database, collectionName, record.id)
        }));
        const snapshots = await Promise.all(candidates.map(({ reference }) => transaction.get(reference)));
        const missing = candidates.filter((_, index) => {
          const snapshot = snapshots[index];
          if (!snapshot) throw new Error("Firestore tidak mengembalikan hasil pemeriksaan dokumen cadangan.");
          return !snapshot.exists();
        });
        missing.forEach(({ record, reference }) => {
          const data = collectionName === "cashSummary"
            ? { ...record.data, updatedAt: serverTimestamp() }
            : record.data;
          transaction.set(reference, data);
        });
        if (missing.length > 0) {
          appendAuditEventToTransaction(transaction, database, {
            actorUid,
            action: "backup_restored",
            entity: "backup",
            entityId: backup.exportedAt
          });
        }
        return missing.length;
      });
      restored += restoredInChunk;
      skipped += chunk.length - restoredInChunk;
    }
  }

  return { restored, skipped };
}
