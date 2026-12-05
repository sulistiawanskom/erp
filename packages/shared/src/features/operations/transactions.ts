import {
  doc,
  increment,
  runTransaction,
  serverTimestamp,
  type DocumentSnapshot,
  type Firestore
} from "firebase/firestore";
import { getLocalDateKey } from "../attendance";
import { appendAuditEventToTransaction, createAuditEventReference } from "./audit";
import type {
  CashDirection,
  CashSource,
  PurchaseOrderItem
} from "./types";

export interface CashMutation {
  entryId: string;
  actorUid: string;
  direction: CashDirection;
  category: string;
  amount: number;
  description: string;
  date?: string;
  sourceType: CashSource;
  sourceId: string;
}

function requirePositiveAmount(amount: number, label: string): void {
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new Error(`${label} harus berupa bilangan Rupiah bulat yang lebih besar dari nol.`);
  }
}

function cashPayload(input: CashMutation) {
  requirePositiveAmount(input.amount, "Nominal");
  if (!input.category.trim() || !input.description.trim()) throw new Error("Kategori dan catatan transaksi wajib diisi.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date ?? getLocalDateKey())) throw new Error("Tanggal transaksi tidak valid.");
  return {
    direction: input.direction,
    category: input.category.trim(),
    amount: input.amount,
    description: input.description.trim(),
    date: input.date ?? getLocalDateKey(),
    sourceType: input.sourceType,
    sourceId: input.sourceId,
    createdBy: input.actorUid,
    createdAt: serverTimestamp()
  };
}

function appendCashAndBalance(
  transaction: Parameters<Parameters<typeof runTransaction>[1]>[0],
  database: Firestore,
  input: CashMutation
) {
  const entryId = `${input.actorUid}_${input.entryId}`;
  const entryRef = doc(database, "cashEntries", entryId);
  const summaryRef = doc(database, "cashSummary", "main");
  transaction.set(entryRef, cashPayload(input));
  appendAuditEventToTransaction(transaction, database, {
    actorUid: input.actorUid,
    action: "created",
    entity: "cashEntry",
    entityId: entryId
  });
  transaction.set(summaryRef, {
    balance: increment(input.direction === "income" ? input.amount : -input.amount),
    lastEntryId: entryId,
    updatedAt: serverTimestamp()
  }, { merge: true });
  return entryRef;
}

export async function recordManualCashEntry(database: Firestore, input: CashMutation): Promise<void> {
  const entryRef = doc(database, "cashEntries", `${input.actorUid}_${input.entryId}`);
  await runTransaction(database, async (transaction) => {
    const existing = await transaction.get(entryRef);
    if (existing.exists()) return;
    appendCashAndBalance(transaction, database, input);
  });
}

export interface NewCustomerOrder {
  id: string;
  initialPaymentId: string;
  actorUid: string;
  customerName: string;
  customerPhone: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  stockMode: "inventory" | "specialOrder";
  inventoryId: string | null;
  downPayment: number;
}

export async function createCustomerOrder(
  database: Firestore,
  input: NewCustomerOrder
): Promise<void> {
  if (!Number.isSafeInteger(input.quantity) || input.quantity <= 0) throw new Error("Jumlah barang harus lebih dari nol.");
  requirePositiveAmount(input.unitPrice, "Harga satuan");
  if (!Number.isSafeInteger(input.downPayment) || input.downPayment < 0) throw new Error("DP tidak valid.");
  const totalPrice = input.quantity * input.unitPrice;
  if (!Number.isSafeInteger(totalPrice) || input.downPayment > totalPrice) throw new Error("DP tidak boleh melebihi total pesanan.");
  if (input.stockMode === "inventory" && !input.inventoryId) throw new Error("Pilih barang stok untuk pesanan ini.");

  const orderRef = doc(database, "customerOrders", input.id);
  const cashEntryRef = input.downPayment > 0
    ? doc(database, "cashEntries", `${input.actorUid}_${input.initialPaymentId}`)
    : null;
  const summaryRef = doc(database, "cashSummary", "main");
  const orderAuditRef = createAuditEventReference(database);
  const paymentAuditRef = cashEntryRef ? createAuditEventReference(database) : null;

  await runTransaction(database, async (transaction) => {
    const orderSnapshot = await transaction.get(orderRef);
    if (orderSnapshot.exists()) return;
    if (cashEntryRef) {
      const cashSnapshot = await transaction.get(cashEntryRef);
      if (cashSnapshot.exists()) throw new Error("ID pembayaran sudah digunakan. Muat ulang sebelum mencoba kembali.");
    }

    transaction.set(orderRef, {
      customerName: input.customerName.trim(),
      customerPhone: input.customerPhone.trim(),
      productName: input.productName.trim(),
      quantity: input.quantity,
      unitPrice: input.unitPrice,
      totalPrice,
      paidAmount: input.downPayment,
      stockMode: input.stockMode,
      inventoryId: input.inventoryId,
      status: "pending",
      stockDeducted: false,
      createdBy: input.actorUid,
      createdAt: serverTimestamp(),
      ...(cashEntryRef ? {
        lastPaymentEntryId: cashEntryRef.id,
        lastPaymentAmount: input.downPayment
      } : {})
    });
    appendAuditEventToTransaction(transaction, database, {
      actorUid: input.actorUid,
      action: "created",
      entity: "customerOrder",
      entityId: input.id
    }, orderAuditRef);

    if (cashEntryRef) {
      transaction.set(cashEntryRef, cashPayload({
        entryId: input.initialPaymentId,
        actorUid: input.actorUid,
        direction: "income",
        category: "DP Pesanan",
        amount: input.downPayment,
        description: `DP · ${input.productName.trim()} (${input.customerName.trim()})`,
        sourceType: "customerOrder",
        sourceId: input.id
      }));
      if (paymentAuditRef) {
        appendAuditEventToTransaction(transaction, database, {
          actorUid: input.actorUid,
          action: "created",
          entity: "cashEntry",
          entityId: cashEntryRef.id
        }, paymentAuditRef);
      }
      transaction.set(summaryRef, {
        balance: increment(input.downPayment),
        lastEntryId: cashEntryRef.id,
        updatedAt: serverTimestamp()
      }, { merge: true });
    }
  });
}

export interface PaymentInput {
  actorUid: string;
  paymentId: string;
  amount: number;
  description: string;
}

export async function recordServicePayment(
  database: Firestore,
  serviceId: string,
  input: PaymentInput
): Promise<void> {
  requirePositiveAmount(input.amount, "Pembayaran");
  const serviceRef = doc(database, "services", serviceId);
  const entryRef = doc(database, "cashEntries", `${input.actorUid}_${input.paymentId}`);
  const summaryRef = doc(database, "cashSummary", "main");
  const serviceAuditRef = createAuditEventReference(database);
  await runTransaction(database, async (transaction) => {
    const [serviceSnapshot, entrySnapshot] = await Promise.all([
      transaction.get(serviceRef),
      transaction.get(entryRef)
    ]);
    if (entrySnapshot.exists()) return;
    if (!serviceSnapshot.exists()) throw new Error("Data servis tidak ditemukan.");
    const service = serviceSnapshot.data();
    if (service.status !== "completed" && service.status !== "collected") {
      throw new Error("Pembayaran servis dicatat saat status Selesai atau Diambil.");
    }
    const paidAmount = typeof service.paidAmount === "number" ? service.paidAmount : 0;
    const totalCost = typeof service.totalCost === "number" ? service.totalCost : 0;
    if (input.amount > totalCost - paidAmount) throw new Error("Pembayaran melebihi sisa biaya servis.");

    transaction.update(serviceRef, {
      paidAmount: paidAmount + input.amount,
      lastPaymentEntryId: entryRef.id,
      lastPaymentAmount: input.amount,
      updatedAt: serverTimestamp()
    });
    appendAuditEventToTransaction(transaction, database, {
      actorUid: input.actorUid,
      action: "payment_recorded",
      entity: "service",
      entityId: serviceId
    }, serviceAuditRef);
    appendCashAndBalance(transaction, database, {
      entryId: input.paymentId,
      actorUid: input.actorUid,
      direction: "income",
      category: "Pembayaran Servis",
      amount: input.amount,
      description: input.description,
      sourceType: "service",
      sourceId: serviceId
    });
  });
}

export async function recordCustomerOrderPayment(
  database: Firestore,
  orderId: string,
  input: PaymentInput
): Promise<void> {
  requirePositiveAmount(input.amount, "Pembayaran");
  const orderRef = doc(database, "customerOrders", orderId);
  const entryRef = doc(database, "cashEntries", `${input.actorUid}_${input.paymentId}`);
  const orderAuditRef = createAuditEventReference(database);
  await runTransaction(database, async (transaction) => {
    const [orderSnapshot, entrySnapshot] = await Promise.all([
      transaction.get(orderRef),
      transaction.get(entryRef)
    ]);
    if (entrySnapshot.exists()) return;
    if (!orderSnapshot.exists()) throw new Error("Data order pesanan tidak ditemukan.");
    const order = orderSnapshot.data();
    if (order.status === "cancelled") throw new Error("Order yang dibatalkan tidak dapat menerima pembayaran.");
    const paidAmount = typeof order.paidAmount === "number" ? order.paidAmount : 0;
    const totalPrice = typeof order.totalPrice === "number" ? order.totalPrice : 0;
    if (input.amount > totalPrice - paidAmount) throw new Error("Pembayaran melebihi sisa tagihan.");

    transaction.update(orderRef, {
      paidAmount: paidAmount + input.amount,
      lastPaymentEntryId: entryRef.id,
      lastPaymentAmount: input.amount,
      updatedAt: serverTimestamp()
    });
    appendAuditEventToTransaction(transaction, database, {
      actorUid: input.actorUid,
      action: "payment_recorded",
      entity: "customerOrder",
      entityId: orderId
    }, orderAuditRef);
    appendCashAndBalance(transaction, database, {
      entryId: input.paymentId,
      actorUid: input.actorUid,
      direction: "income",
      category: "Pembayaran Pesanan",
      amount: input.amount,
      description: input.description,
      sourceType: "customerOrder",
      sourceId: orderId
    });
  });
}

export async function markCustomerOrderPickedUp(
  database: Firestore,
  orderId: string,
  actorUid: string
): Promise<void> {
  const orderRef = doc(database, "customerOrders", orderId);
  const orderAuditRef = createAuditEventReference(database);
  await runTransaction(database, async (transaction) => {
    const orderSnapshot = await transaction.get(orderRef);
    if (!orderSnapshot.exists()) throw new Error("Data order pesanan tidak ditemukan.");
    const order = orderSnapshot.data();
    if (order.status === "picked_up") return;
    if (order.status === "cancelled") throw new Error("Order yang dibatalkan tidak dapat diserahkan.");
    if (order.status !== "ready") throw new Error("Ubah status pesanan menjadi Siap diambil sebelum menyerahkan barang.");
    const paidAmount = typeof order.paidAmount === "number" ? order.paidAmount : 0;
    const totalPrice = typeof order.totalPrice === "number" ? order.totalPrice : 0;
    if (paidAmount < totalPrice) throw new Error("Lunasi sisa tagihan sebelum menyerahkan barang.");

    const usesStock = order.stockMode === "inventory";
    const inventoryId = typeof order.inventoryId === "string" ? order.inventoryId : "";
    const inventoryRef = usesStock && inventoryId ? doc(database, "inventory", inventoryId) : null;
    const inventorySnapshot = inventoryRef ? await transaction.get(inventoryRef) : null;
    if (usesStock) {
      if (!inventoryRef || !inventorySnapshot || !inventorySnapshot.exists()) {
        throw new Error("Barang stok tidak ditemukan.");
      }
      const stock = inventorySnapshot.data();
      const quantity = typeof stock.quantity === "number" ? stock.quantity : 0;
      const requestedQuantity = typeof order.quantity === "number" ? order.quantity : 0;
      if (quantity < requestedQuantity) throw new Error("Stok tidak cukup untuk menyerahkan pesanan.");
      transaction.update(inventoryRef, {
        quantity: quantity - requestedQuantity,
        lastStockEventId: orderId,
        updatedAt: serverTimestamp()
      });
    }
    transaction.update(orderRef, {
      status: "picked_up",
      stockDeducted: usesStock,
      pickedUpAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    appendAuditEventToTransaction(transaction, database, {
      actorUid,
      action: "status_changed",
      entity: "customerOrder",
      entityId: orderId
    }, orderAuditRef);
    if (inventoryRef) {
      appendAuditEventToTransaction(transaction, database, {
        actorUid,
        action: "stock_adjusted",
        entity: "inventory",
        entityId: inventoryRef.id
      });
    }
  });
}

export async function receiveSupplierPurchase(
  database: Firestore,
  purchaseId: string,
  actorUid: string
): Promise<void> {
  const purchaseRef = doc(database, "purchaseOrders", purchaseId);
  const entryRef = doc(database, "cashEntries", `${actorUid}_purchase_${purchaseId}_received`);
  const summaryRef = doc(database, "cashSummary", "main");

  await runTransaction(database, async (transaction) => {
    const [purchaseSnapshot, entrySnapshot] = await Promise.all([
      transaction.get(purchaseRef),
      transaction.get(entryRef)
    ]);
    if (!purchaseSnapshot.exists()) throw new Error("Data order belanja tidak ditemukan.");
    const purchase = purchaseSnapshot.data();
    if (entrySnapshot.exists()) {
      if (purchase.status === "received" && purchase.receivedEntryId === entryRef.id) return;
      throw new Error("Ledger penerimaan sudah ada tetapi status order tidak konsisten. Minta owner memeriksa data.");
    }
    if (purchase.status === "received") throw new Error("Order tercatat diterima tetapi ledger kas tidak ditemukan. Minta owner memeriksa data.");
    if (purchase.status === "cancelled") throw new Error("Order yang dibatalkan tidak dapat diterima.");
    if (!Array.isArray(purchase.items) || purchase.items.length === 0) throw new Error("Order belanja tidak memiliki barang.");

    const items = purchase.items as PurchaseOrderItem[];
    const stockTotals = new Map<string, number>();
    let calculatedTotal = 0;
    items.forEach((item) => {
      if (
        !item.inventoryId
        || !Number.isSafeInteger(item.quantity)
        || item.quantity <= 0
        || !Number.isSafeInteger(item.unitCost)
        || item.unitCost <= 0
      ) {
        throw new Error("Detail barang order belanja tidak valid.");
      }
      stockTotals.set(item.inventoryId, (stockTotals.get(item.inventoryId) ?? 0) + item.quantity);
      calculatedTotal += item.quantity * item.unitCost;
    });
    const inventoryRefs = [...stockTotals.keys()].map((inventoryId) => doc(database, "inventory", inventoryId));
    const inventorySnapshots: DocumentSnapshot[] = [];
    for (const inventoryRef of inventoryRefs) {
      inventorySnapshots.push(await transaction.get(inventoryRef));
    }
    if (inventorySnapshots.some((snapshot) => !snapshot.exists())) {
      throw new Error("Salah satu barang stok pada order belanja sudah tidak ditemukan.");
    }

    const totalCost = typeof purchase.totalCost === "number" ? purchase.totalCost : 0;
    requirePositiveAmount(totalCost, "Total belanja");
    if (calculatedTotal !== totalCost) throw new Error("Total order belanja tidak sesuai dengan detail barang.");
    const stockUpdates = inventoryRefs.map((inventoryRef, index) => {
      const snapshot = inventorySnapshots[index];
      if (!snapshot || !snapshot.exists()) throw new Error("Salah satu barang stok pada order belanja sudah tidak ditemukan.");
      const stock = snapshot.data();
      const currentQuantity = typeof stock.quantity === "number" ? stock.quantity : 0;
      const incomingQuantity = stockTotals.get(inventoryRef.id) ?? 0;
      return { inventoryRef, quantity: currentQuantity + incomingQuantity };
    });

    stockUpdates.forEach(({ inventoryRef, quantity }) => {
      transaction.update(inventoryRef, { quantity, lastStockEventId: purchaseId, updatedAt: serverTimestamp() });
      appendAuditEventToTransaction(transaction, database, {
        actorUid,
        action: "stock_adjusted",
        entity: "inventory",
        entityId: inventoryRef.id
      });
    });
    transaction.update(purchaseRef, {
      status: "received",
      receivedEntryId: entryRef.id,
      receivedAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    appendAuditEventToTransaction(transaction, database, {
      actorUid,
      action: "received",
      entity: "purchaseOrder",
      entityId: purchaseId
    });
    transaction.set(entryRef, cashPayload({
      entryId: `purchase_${purchaseId}_received`,
      actorUid,
      direction: "expense",
      category: "Belanja Stok",
      amount: totalCost,
      description: `Penerimaan order supplier · ${String(purchase.supplierName ?? "Supplier")}`,
      sourceType: "purchaseOrder",
      sourceId: purchaseId
    }));
    appendAuditEventToTransaction(transaction, database, {
      actorUid,
      action: "created",
      entity: "cashEntry",
      entityId: entryRef.id
    });
    transaction.set(summaryRef, {
      balance: increment(-totalCost),
      lastEntryId: entryRef.id,
      updatedAt: serverTimestamp()
    }, { merge: true });
  });
}
