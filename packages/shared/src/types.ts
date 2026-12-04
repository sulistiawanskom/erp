export const STAFF_PERMISSIONS = [
  "viewCash",
  "inputCash",
  "manageStock",
  "manageServices",
  "manageOrders",
  "managePurchases"
] as const;

export type StaffPermission = (typeof STAFF_PERMISSIONS)[number];
export type StaffPermissions = Record<StaffPermission, boolean>;
export type TaskFrequency = "daily" | "weekly" | "monthly" | "yearly";

export const PERMISSION_LABELS: Record<StaffPermission, string> = {
  viewCash: "Lihat Saldo/Omzet Kas",
  inputCash: "Input Kas",
  manageStock: "Kelola Stok",
  manageServices: "Kelola Servis",
  manageOrders: "Kelola Order Pesanan",
  managePurchases: "Kelola Order Belanja"
};

export interface UserProfile {
  uid: string;
  email: string;
  name: string;
  whatsapp: string;
  role: string;
  accountType: "owner" | "staff";
  permissions: StaffPermissions;
  createdAt?: unknown;
}

export const EMPTY_PERMISSIONS: StaffPermissions = {
  viewCash: false,
  inputCash: false,
  manageStock: false,
  manageServices: false,
  manageOrders: false,
  managePurchases: false
};
