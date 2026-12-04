import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useState
} from "react";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  type User
} from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { auth, db, firebaseConfigured } from "../firebase";
import { EMPTY_PERMISSIONS, type UserProfile } from "../types";

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  error: string | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

interface AuthProviderProps {
  children: ReactNode;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return "Terjadi kesalahan yang tidak diketahui.";
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!auth || !db) {
      setLoading(false);
      return;
    }

    let profileUnsubscribe: (() => void) | undefined;
    const authUnsubscribe = onAuthStateChanged(auth, (nextUser) => {
      profileUnsubscribe?.();
      profileUnsubscribe = undefined;
      setUser(nextUser);
      setProfile(null);
      if (!nextUser || !db) {
        setLoading(false);
        return;
      }

      setLoading(true);
      profileUnsubscribe = onSnapshot(
        doc(db, "users", nextUser.uid),
        (snapshot) => {
          if (!snapshot.exists()) {
            setProfile(null);
          } else {
            const data = snapshot.data();
            setProfile({
              uid: nextUser.uid,
              email: typeof data.email === "string" ? data.email : nextUser.email ?? "",
              name: typeof data.name === "string" ? data.name : "",
              whatsapp: typeof data.whatsapp === "string" ? data.whatsapp : "",
              role: typeof data.role === "string" ? data.role : "",
              accountType: data.accountType === "owner" ? "owner" : "staff",
              permissions: { ...EMPTY_PERMISSIONS, ...data.permissions }
            });
          }
          setLoading(false);
        },
        (snapshotError) => {
          setError(snapshotError.message);
          setLoading(false);
        }
      );
    });
    return () => {
      profileUnsubscribe?.();
      authUnsubscribe();
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      profile,
      loading,
      error,
      async login(email, password) {
        if (!firebaseConfigured || !auth) {
          throw new Error("Konfigurasi Firebase belum lengkap. Periksa file .env.local.");
        }
        await signInWithEmailAndPassword(auth, email.trim(), password);
        setError(null);
      },
      async logout() {
        if (auth) await signOut(auth);
      }
    }),
    [user, profile, loading, error]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth harus digunakan di dalam AuthProvider.");
  return context;
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return getErrorMessage(error);
}
