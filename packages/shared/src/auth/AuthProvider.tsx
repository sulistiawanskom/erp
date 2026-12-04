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
import { doc, onSnapshot, setDoc } from "firebase/firestore";
import { auth, db, firebaseConfigured } from "../firebase";
import { EMPTY_PERMISSIONS, type UserProfile } from "../types";

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  demoAudience: "owner" | "staff" | null;
  loading: boolean;
  error: string | null;
  login: (email: string, password: string) => Promise<void>;
  startDemo: (audience: "owner" | "staff") => void;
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

const configuredOwnerEmail = (import.meta.env.VITE_OWNER_EMAIL ?? "").trim().toLowerCase();

function isConfiguredOwnerEmail(email: string | null): boolean {
  return configuredOwnerEmail.length > 0 && email?.trim().toLowerCase() === configuredOwnerEmail;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [demoAudience, setDemoAudience] = useState<"owner" | "staff" | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!auth || !db) {
      setLoading(false);
      return;
    }

    let profileUnsubscribe: (() => void) | undefined;
    let profileGeneration = 0;
    const authUnsubscribe = onAuthStateChanged(auth, (nextUser) => {
      const currentGeneration = ++profileGeneration;
      profileUnsubscribe?.();
      profileUnsubscribe = undefined;
      setUser(nextUser);
      setProfile(null);
      if (nextUser) setDemoAudience(null);
      setError(null);
      if (!nextUser || !db) {
        setLoading(false);
        return;
      }

      setLoading(true);
      const profileRef = doc(db, "users", nextUser.uid);
      const ownerAccount = isConfiguredOwnerEmail(nextUser.email);
      if (ownerAccount) {
        const ownerProfile: UserProfile = {
          uid: nextUser.uid,
          email: nextUser.email ?? configuredOwnerEmail,
          name: "",
          whatsapp: "",
          role: "Owner",
          accountType: "owner",
          permissions: { ...EMPTY_PERMISSIONS }
        };
        setProfile(ownerProfile);
        void setDoc(
          profileRef,
          {
            uid: nextUser.uid,
            email: ownerProfile.email,
            accountType: "owner"
          },
          { merge: true }
        ).catch((profileError) => {
          if (currentGeneration === profileGeneration) {
            setError(getErrorMessage(profileError));
          }
        });
      }

      profileUnsubscribe = onSnapshot(
        profileRef,
        (snapshot) => {
          if (currentGeneration !== profileGeneration) return;
          if (!snapshot.exists()) {
            if (!ownerAccount) setProfile(null);
          } else {
            const data = snapshot.data();
            setProfile({
              uid: nextUser.uid,
              email: typeof data.email === "string" ? data.email : nextUser.email ?? "",
              name: typeof data.name === "string" ? data.name : "",
              whatsapp: typeof data.whatsapp === "string" ? data.whatsapp : "",
              role: typeof data.role === "string" ? data.role : ownerAccount ? "Owner" : "",
              title: typeof data.title === "string" ? data.title : "",
              profilePhotoUrl: typeof data.profilePhotoUrl === "string" ? data.profilePhotoUrl : "",
              coverPhotoUrl: typeof data.coverPhotoUrl === "string" ? data.coverPhotoUrl : "",
              address: typeof data.address === "string" ? data.address : "",
              birthDate: typeof data.birthDate === "string" ? data.birthDate : "",
              emergencyContactName: typeof data.emergencyContactName === "string" ? data.emergencyContactName : "",
              emergencyContactPhone: typeof data.emergencyContactPhone === "string" ? data.emergencyContactPhone : "",
              socialLinks: Array.isArray(data.socialLinks)
                ? data.socialLinks.filter((link): link is { platform: string; url: string } =>
                  typeof link === "object"
                  && link !== null
                  && "platform" in link
                  && typeof link.platform === "string"
                  && "url" in link
                  && typeof link.url === "string"
                ).slice(0, 6)
                : [],
              createdAt: data.createdAt,
              accountType: ownerAccount || data.accountType === "owner" ? "owner" : "staff",
              permissions: { ...EMPTY_PERMISSIONS, ...data.permissions }
            });
          }
          setLoading(false);
        },
        (snapshotError) => {
          if (currentGeneration !== profileGeneration) return;
          setError(snapshotError.message);
          if (!ownerAccount) setProfile(null);
          setLoading(false);
        }
      );
    });
    return () => {
      profileGeneration += 1;
      profileUnsubscribe?.();
      authUnsubscribe();
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      profile,
      demoAudience,
      loading,
      error,
      async login(email, password) {
        if (!firebaseConfigured || !auth) {
          throw new Error("Konfigurasi Firebase belum lengkap. Periksa file .env.local.");
        }
        setError(null);
        await signInWithEmailAndPassword(auth, email.trim(), password);
      },
      startDemo(audience) {
        setDemoAudience(audience);
      },
      async logout() {
        setDemoAudience(null);
        if (auth) await signOut(auth);
      }
    }),
    [user, profile, demoAudience, loading, error]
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
