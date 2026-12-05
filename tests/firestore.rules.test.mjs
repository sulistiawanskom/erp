import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, beforeEach, test } from "node:test";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment
} from "@firebase/rules-unit-testing";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch
} from "firebase/firestore";

const projectId = "demo-wawancellcomp";
const ownerEmail = process.env.VITE_OWNER_EMAIL?.trim() || "admin@wawancellcomp.my.id";
const staffUid = "staff-rules-test";
let testEnvironment;

before(async () => {
  const rules = await readFile(new URL("../firestore.rules", import.meta.url), "utf8");
  testEnvironment = await initializeTestEnvironment({
    projectId,
    firestore: { rules }
  });
});

after(async () => {
  await testEnvironment?.cleanup();
});

beforeEach(async () => {
  await testEnvironment.clearFirestore();
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    const database = context.firestore();
    await setDoc(doc(database, "users", staffUid), {
      uid: staffUid,
      email: "staff@wawancellcomp.my.id",
      accountType: "staff",
      role: "Kasir",
      permissions: {
        inputCash: true,
        manageOrders: true,
        manageServices: false,
        manageStock: false,
        managePurchases: false,
        viewCash: false
      }
    });
    await setDoc(doc(database, "settings", "attendance"), {
      storeLatitude: 1,
      storeLongitude: 1,
      radiusMeters: 100,
      attendanceTypes: ["Masuk"]
    });
    await setDoc(doc(database, "cashSummary", "main"), {
      balance: 0,
      lastEntryId: "seed",
      updatedAt: Timestamp.now()
    });
  });
});

function ownerDatabase() {
  return testEnvironment.authenticatedContext("rules-owner", { email: ownerEmail }).firestore();
}

function staffDatabase() {
  return testEnvironment.authenticatedContext(staffUid, {
    email: "staff@wawancellcomp.my.id"
  }).firestore();
}

function validTask() {
  return {
    title: "Pemeriksaan rutin bulanan",
    description: "Periksa area kerja",
    kind: "routine",
    frequency: "monthly",
    dueAt: Timestamp.fromDate(new Date("2026-12-15T10:00:00.000Z")),
    priority: "medium",
    assignedTo: staffUid,
    assignedToName: "Staff Test",
    assignedToRole: "Kasir",
    active: true,
    createdAt: serverTimestamp(),
    createdBy: "rules-owner"
  };
}

test("configured owner email can create a monthly routine task; staff cannot", async () => {
  await assertSucceeds(setDoc(doc(ownerDatabase(), "tasks", "monthly-task"), validTask()));
  await assertFails(setDoc(doc(staffDatabase(), "tasks", "staff-task"), validTask()));
});

test("staff attendance and its audit event are accepted atomically only in range", async () => {
  const database = staffDatabase();
  const recordId = `${staffUid}_2026-12-05_Masuk`;
  const batch = writeBatch(database);
  batch.set(doc(database, "attendance", recordId), {
    staffUid,
    staffName: "Staff Test",
    date: "2026-12-05",
    type: "Masuk",
    latitude: 1,
    longitude: 1,
    distanceMeters: 12,
    createdAt: serverTimestamp()
  });
  batch.set(doc(collection(database, "auditEvents")), {
    actorUid: staffUid,
    action: "created",
    entity: "attendance",
    entityId: recordId,
    occurredAt: serverTimestamp()
  });
  await assertSucceeds(batch.commit());

  const boundaryId = `${staffUid}_2026-12-06_Masuk`;
  await assertSucceeds(setDoc(doc(database, "attendance", boundaryId), {
    staffUid,
    staffName: "Staff Test",
    date: "2026-12-06",
    type: "Masuk",
    latitude: 1,
    longitude: 1,
    distanceMeters: 100,
    createdAt: serverTimestamp()
  }));

  const outsideId = `${staffUid}_2026-12-07_Masuk`;
  await assertFails(setDoc(doc(database, "attendance", outsideId), {
    staffUid,
    staffName: "Staff Test",
    date: "2026-12-07",
    type: "Masuk",
    latitude: 1,
    longitude: 1,
    distanceMeters: 101,
    createdAt: serverTimestamp()
  }));
  const outsideRecord = await getDoc(doc(ownerDatabase(), "attendance", outsideId));
  assert.equal(outsideRecord.exists(), false);
});

test("staff cash entry, summary, and metadata audit event commit together", async () => {
  const database = staffDatabase();
  const entryId = `${staffUid}_manual-entry`;
  const batch = writeBatch(database);
  batch.set(doc(database, "cashEntries", entryId), {
    direction: "income",
    category: "Penjualan",
    amount: 25000,
    description: "Penjualan tunai",
    date: "2026-12-05",
    sourceType: "manual",
    sourceId: "manual",
    createdBy: staffUid,
    createdAt: serverTimestamp()
  });
  batch.update(doc(database, "cashSummary", "main"), {
    balance: 25000,
    lastEntryId: entryId,
    updatedAt: serverTimestamp()
  });
  batch.set(doc(collection(database, "auditEvents")), {
    actorUid: staffUid,
    action: "created",
    entity: "cashEntry",
    entityId: entryId,
    occurredAt: serverTimestamp()
  });
  await assertSucceeds(batch.commit());
});

test("owner may restore historical attendance and submission documents", async () => {
  const database = ownerDatabase();
  const historicalTimestamp = Timestamp.fromDate(new Date("2026-11-01T04:00:00.000Z"));
  await assertSucceeds(setDoc(doc(database, "attendance", `${staffUid}_2026-11-01_Masuk`), {
    staffUid,
    staffName: "Staff Test",
    date: "2026-11-01",
    type: "Masuk",
    latitude: 1,
    longitude: 1,
    distanceMeters: 20,
    createdAt: historicalTimestamp
  }));
  await assertSucceeds(setDoc(doc(database, "taskSubmissions", "task-1_2026-11-01"), {
    taskId: "task-1",
    taskTitle: "Tugas arsip",
    staffUid,
    staffName: "Staff Test",
    cycleKey: "2026-11-01",
    status: "completed",
    proofUrl: "https://res.cloudinary.com/demo/image/upload/proof.jpg",
    note: "Selesai",
    revisionNote: "",
    submittedAt: historicalTimestamp,
    updatedAt: historicalTimestamp,
    reviewedBy: "rules-owner",
    reviewedAt: historicalTimestamp
  }));
});

test("only owner can read audit history and audit documents are append-only", async () => {
  const database = ownerDatabase();
  await assertSucceeds(setDoc(doc(database, "auditEvents", "owner-event"), {
    actorUid: "rules-owner",
    action: "created",
    entity: "task",
    entityId: "task-1",
    occurredAt: serverTimestamp()
  }));
  await assertSucceeds(getDocs(collection(database, "auditEvents")));
  await assertFails(getDocs(collection(staffDatabase(), "auditEvents")));
  await assertFails(updateDoc(doc(database, "auditEvents", "owner-event"), {
    action: "updated",
    entity: "task"
  }));
});
