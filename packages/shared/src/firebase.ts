import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getDatabase } from "firebase/database";
import { getFirestore } from "firebase/firestore";

const DEFAULT_DASBORUSAHA_RTDB_URL =
  "https://dasborusaha-default-rtdb.asia-southeast1.firebasedatabase.app";

const requiredFirebaseEnv = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
};

function resolveDatabaseUrl(): string | null {
  const configured = import.meta.env.VITE_FIREBASE_DATABASE_URL?.trim();
  if (configured && !configured.startsWith("your_")) {
    return configured;
  }
  if (requiredFirebaseEnv.projectId === "dasborusaha") {
    return DEFAULT_DASBORUSAHA_RTDB_URL;
  }
  return null;
}

export const firebaseDatabaseUrl = resolveDatabaseUrl();

export const firebaseConfigured = Object.values(requiredFirebaseEnv).every(
  (value) => typeof value === "string" && value.length > 0 && !value.startsWith("your_")
);

export const firebaseApp = firebaseConfigured
  ? getApps().length > 0
    ? getApp()
    : initializeApp({
        ...requiredFirebaseEnv,
        ...(firebaseDatabaseUrl ? { databaseURL: firebaseDatabaseUrl } : {})
      })
  : null;

export const auth = firebaseApp ? getAuth(firebaseApp) : null;
export const db = firebaseApp ? getFirestore(firebaseApp) : null;
export const rtdb = firebaseApp && firebaseDatabaseUrl
  ? getDatabase(firebaseApp, firebaseDatabaseUrl)
  : null;
export const rtdbConfigured = rtdb !== null;

export function getFirebaseConfig() {
  if (!firebaseConfigured) {
    throw new Error("Konfigurasi Firebase belum lengkap. Periksa file .env.local.");
  }
  return {
    ...requiredFirebaseEnv,
    ...(firebaseDatabaseUrl ? { databaseURL: firebaseDatabaseUrl } : {})
  };
}
