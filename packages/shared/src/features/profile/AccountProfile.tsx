import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
  type User
} from "firebase/auth";
import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where
} from "firebase/firestore";
import {
  Activity,
  BadgeCheck,
  Cake,
  CalendarDays,
  Camera,
  Check,
  Clock3,
  FileText,
  KeyRound,
  Link2,
  Mail,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
  UserRound,
  UsersRound,
  type LucideIcon
} from "lucide-react";
import { errorMessage } from "../../auth/AuthProvider";
import { db } from "../../firebase";
import { uploadCloudinaryImage } from "../cloudinary";
import { createZohoMailComposeUrl } from "../zohoMail";
import { type SocialLink, type UserProfile } from "../../types";
import { PasswordInput } from "../../ui/PasswordInput";
import { useLanguage } from "../../i18n/LanguageProvider";

interface AccountProfileProps {
  authUser: User;
  profile: UserProfile;
  audience: "owner" | "staff";
}

interface ProfileForm {
  name: string;
  title: string;
  whatsapp: string;
  address: string;
  birthDate: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  socialLinks: SocialLink[];
}

interface ActivityStats {
  attendanceDates: string[];
  assignedTasks: number;
  completedTasks: number;
  reviewTasks: number;
  revisionTasks: number;
}

interface ProfileMetric {
  label: string;
  value: number;
  icon: LucideIcon;
  tone: string;
}

const EMPTY_ACTIVITY: ActivityStats = {
  attendanceDates: [],
  assignedTasks: 0,
  completedTasks: 0,
  reviewTasks: 0,
  revisionTasks: 0
};

const SOCIAL_PLATFORMS = ["Instagram", "TikTok", "Facebook", "YouTube", "X", "LinkedIn", "Lainnya"];

function createProfileForm(profile: UserProfile): ProfileForm {
  return {
    name: profile.name ?? "",
    title: profile.title ?? "",
    whatsapp: profile.whatsapp ?? "",
    address: profile.address ?? "",
    birthDate: profile.birthDate ?? "",
    emergencyContactName: profile.emergencyContactName ?? "",
    emergencyContactPhone: profile.emergencyContactPhone ?? "",
    socialLinks: profile.socialLinks?.map((link) => ({ ...link })) ?? []
  };
}

function getLocalMonthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function getLocalDateKey(date: Date): string {
  return `${getLocalMonthKey(date)}-${String(date.getDate()).padStart(2, "0")}`;
}

function formatDate(value: unknown, unavailable: string): string {
  if (!value || typeof value !== "object" || !("toDate" in value) || typeof value.toDate !== "function") {
    return unavailable;
  }
  const date = value.toDate();
  return date instanceof Date && !Number.isNaN(date.getTime())
    ? `${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}/${date.getFullYear()}`
    : unavailable;
}

function profilePhotoInitials(name: string): string {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("") || "S";
}

function isExternalUrl(value: string): boolean {
  return /^https?:\/\//i.test(value);
}

export function AccountProfile({ authUser, profile, audience }: AccountProfileProps) {
  const { t } = useLanguage();
  const [form, setForm] = useState(() => createProfileForm(profile));
  const [activity, setActivity] = useState(EMPTY_ACTIVITY);
  const [activityLoading, setActivityLoading] = useState(true);
  const [activityError, setActivityError] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingImage, setUploadingImage] = useState<"profile" | "cover" | null>(null);
  const [feedback, setFeedback] = useState<{ type: "error" | "success"; text: string } | null>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);
  const profilePhotoInput = useRef<HTMLInputElement>(null);
  const coverPhotoInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (audience === "owner") {
      setActivityLoading(false);
      return;
    }
    if (!db) {
      setActivityError("Firebase belum dikonfigurasi.");
      setActivityLoading(false);
      return;
    }

    const readySubscriptions = new Set<string>();
    const subscriptionReady = (key: string) => {
      readySubscriptions.add(key);
      setActivityLoading(readySubscriptions.size < 3);
    };
    const failActivityLoad = (key: string, error: Error) => {
      setActivityError(error.message);
      subscriptionReady(key);
    };

    const attendanceUnsubscribe = onSnapshot(
      query(collection(db, "attendance"), where("staffUid", "==", authUser.uid)),
      (snapshot) => {
        const attendanceDates = snapshot.docs
          .map((record) => record.data().date)
          .filter((date): date is string => typeof date === "string");
        setActivity((current) => ({ ...current, attendanceDates }));
        subscriptionReady("attendance");
      },
      (error) => failActivityLoad("attendance", error)
    );
    const taskUnsubscribe = onSnapshot(
      query(collection(db, "tasks"), where("assignedTo", "==", authUser.uid)),
      (snapshot) => {
        setActivity((current) => ({
          ...current,
          assignedTasks: snapshot.docs.filter((task) => task.data().active === true).length
        }));
        subscriptionReady("tasks");
      },
      (error) => failActivityLoad("tasks", error)
    );
    const submissionUnsubscribe = onSnapshot(
      query(collection(db, "taskSubmissions"), where("staffUid", "==", authUser.uid)),
      (snapshot) => {
        const counts = snapshot.docs.reduce(
          (result, submission) => {
            const status = submission.data().status;
            if (status === "completed") result.completedTasks += 1;
            else if (status === "pending_review") result.reviewTasks += 1;
            else if (status === "revision") result.revisionTasks += 1;
            return result;
          },
          { completedTasks: 0, reviewTasks: 0, revisionTasks: 0 }
        );
        setActivity((current) => ({ ...current, ...counts }));
        subscriptionReady("submissions");
      },
      (error) => failActivityLoad("submissions", error)
    );

    return () => {
      attendanceUnsubscribe();
      taskUnsubscribe();
      submissionUnsubscribe();
    };
  }, [authUser.uid, audience]);

  const attendanceThisMonth = new Set(
    activity.attendanceDates.filter((date) => date.startsWith(getLocalMonthKey(new Date())))
  ).size;
  const metrics: ProfileMetric[] = [
    { label: t("Hari hadir bulan ini"), value: attendanceThisMonth, icon: CalendarDays, tone: "profile-metric-green" },
    { label: t("Tugas diberikan"), value: activity.assignedTasks, icon: FileText, tone: "profile-metric-blue" },
    { label: t("Menunggu review"), value: activity.reviewTasks, icon: Clock3, tone: "profile-metric-amber" },
    { label: t("Tugas selesai"), value: activity.completedTasks, icon: Check, tone: "profile-metric-green" }
  ];

  function updateField<K extends keyof ProfileForm>(field: K, value: ProfileForm[K]) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function updateSocialLink(index: number, field: keyof SocialLink, value: string) {
    setForm((current) => ({
      ...current,
      socialLinks: current.socialLinks.map((link, linkIndex) =>
        linkIndex === index ? { ...link, [field]: value } : link
      )
    }));
  }

  function addSocialLink() {
    if (form.socialLinks.length < 6) {
      updateField("socialLinks", [...form.socialLinks, { platform: "Instagram", url: "" }]);
    }
  }

  function removeSocialLink(index: number) {
    updateField("socialLinks", form.socialLinks.filter((_, linkIndex) => linkIndex !== index));
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    if (!db) {
      setFeedback({ type: "error", text: "Firebase belum dikonfigurasi. Profil tidak dapat disimpan." });
      return;
    }
    if (form.birthDate && form.birthDate > getLocalDateKey(new Date())) {
      setFeedback({ type: "error", text: "Tanggal lahir tidak boleh berada di masa depan." });
      return;
    }
    if (form.socialLinks.length > 6) {
      setFeedback({ type: "error", text: "Maksimal enam akun media sosial." });
      return;
    }
    if (form.socialLinks.some((link) => !link.platform.trim() || !link.url.trim())) {
      setFeedback({ type: "error", text: "Lengkapi platform dan akun/tautan untuk setiap media sosial." });
      return;
    }

    setSavingProfile(true);
    try {
      await updateDoc(doc(db, "users", authUser.uid), {
        ...(audience === "owner" ? { name: form.name.trim() } : {}),
        title: form.title.trim(),
        whatsapp: form.whatsapp.trim(),
        address: form.address.trim(),
        birthDate: form.birthDate,
        emergencyContactName: form.emergencyContactName.trim(),
        emergencyContactPhone: form.emergencyContactPhone.trim(),
        socialLinks: form.socialLinks.map((link) => ({
          platform: link.platform.trim(),
          url: link.url.trim()
        })),
        updatedAt: serverTimestamp()
      });
      setFeedback({ type: "success", text: "Profil berhasil disimpan dan tersinkron." });
    } catch (saveError) {
      setFeedback({ type: "error", text: `Profil gagal disimpan. ${errorMessage(saveError)}` });
    } finally {
      setSavingProfile(false);
    }
  }

  async function saveUploadedImage(kind: "profile" | "cover", file: File) {
    setFeedback(null);
    if (!db) {
      setFeedback({ type: "error", text: "Firebase belum dikonfigurasi. Foto tidak dapat disimpan." });
      return;
    }
    setUploadingImage(kind);
    try {
      const imageUrl = await uploadCloudinaryImage(file);
      await updateDoc(doc(db, "users", authUser.uid), {
        [kind === "profile" ? "profilePhotoUrl" : "coverPhotoUrl"]: imageUrl,
        updatedAt: serverTimestamp()
      });
      setFeedback({ type: "success", text: kind === "profile" ? "Foto profil berhasil diperbarui." : "Foto sampul berhasil diperbarui." });
    } catch (uploadError) {
      setFeedback({ type: "error", text: `Foto gagal diunggah. ${errorMessage(uploadError)}` });
    } finally {
      setUploadingImage(null);
    }
  }

  async function removeImage(kind: "profile" | "cover") {
    setFeedback(null);
    if (!db) {
      setFeedback({ type: "error", text: "Firebase belum dikonfigurasi. Foto tidak dapat dihapus." });
      return;
    }
    setUploadingImage(kind);
    try {
      await updateDoc(doc(db, "users", authUser.uid), {
        [kind === "profile" ? "profilePhotoUrl" : "coverPhotoUrl"]: "",
        updatedAt: serverTimestamp()
      });
      setFeedback({ type: "success", text: kind === "profile" ? "Foto profil dihapus." : "Foto sampul dihapus." });
    } catch (removeError) {
      setFeedback({ type: "error", text: `Foto gagal dihapus. ${errorMessage(removeError)}` });
    } finally {
      setUploadingImage(null);
    }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    if (newPassword.length < 6) {
      setFeedback({ type: "error", text: "Kata sandi baru minimal 6 karakter." });
      return;
    }
    if (newPassword !== confirmPassword) {
      setFeedback({ type: "error", text: "Konfirmasi kata sandi baru tidak sama." });
      return;
    }
    if (!authUser.email) {
      setFeedback({ type: "error", text: "Email akun tidak tersedia untuk verifikasi ulang." });
      return;
    }

    setChangingPassword(true);
    try {
      const credential = EmailAuthProvider.credential(authUser.email, currentPassword);
      await reauthenticateWithCredential(authUser, credential);
      await updatePassword(authUser, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setFeedback({ type: "success", text: "Kata sandi berhasil diganti." });
    } catch (passwordError) {
      setFeedback({ type: "error", text: `Kata sandi gagal diganti. ${errorMessage(passwordError)}` });
    } finally {
      setChangingPassword(false);
    }
  }

  function handleImageChange(kind: "profile" | "cover", file: File | undefined) {
    if (file) void saveUploadedImage(kind, file);
  }

  const profileImage = profile.profilePhotoUrl ?? "";
  const coverImage = profile.coverPhotoUrl ?? "";
  const displayName = audience === "owner" ? form.name || profile.name : profile.name;

  return (
    <div className="page-stack staff-profile-page">
      <section className="page-heading">
        <div>
          <div className="eyebrow"><span className="status-dot" /> {audience === "owner" ? t("Profil owner") : t("Profil karyawan")}</div>
          <h1>{t("Profil saya")}<span className="brand-accent">.</span></h1>
          <p className="muted">{t("Kelola informasi pribadi, pantau aktivitas, dan keamanan akun Anda.")}</p>
        </div>
        <span className="role-pill"><BadgeCheck size={15} />{audience === "owner" ? t("Owner") : profile.role || "Staff"}</span>
      </section>

      {feedback && (
        <div className={`feedback-banner ${feedback.type === "error" ? "feedback-error" : "feedback-success"}`} role={feedback.type === "error" ? "alert" : "status"}>
          {feedback.type === "success" ? <Check size={17} /> : <ShieldCheck size={17} />}
          <span>{feedback.text}</span>
        </div>
      )}

      <section className="profile-hero glass-panel">
        <div className={`profile-cover ${coverImage ? "profile-cover-has-image" : ""}`}>
          {coverImage && <img src={coverImage} alt="Foto sampul profil" />}
          <div className="profile-cover-shade" />
          <div className="profile-cover-controls">
            <input ref={coverPhotoInput} className="visually-hidden" type="file" accept="image/*" aria-label="Pilih foto sampul" onChange={(event) => {
              handleImageChange("cover", event.target.files?.[0]);
              event.target.value = "";
            }} />
            <button type="button" className="secondary-button profile-image-button" onClick={() => coverPhotoInput.current?.click()} disabled={uploadingImage === "cover"}>
              {uploadingImage === "cover" ? <span className="button-spinner" /> : <Upload size={15} />}
              {uploadingImage === "cover" ? t("Mengunggah...") : t("Ubah sampul")}
            </button>
            {coverImage && <button type="button" className="icon-button profile-image-remove" aria-label={t("Hapus foto sampul")} onClick={() => void removeImage("cover")} disabled={uploadingImage === "cover"}><Trash2 size={15} /></button>}
          </div>
        </div>
        <div className="profile-hero-body">
          <div className="profile-avatar-wrap">
            {profileImage ? <img className="profile-avatar-image" src={profileImage} alt={`${t("Foto profil")} ${displayName}`} /> : <span className="profile-avatar-fallback">{profilePhotoInitials(displayName || "")}</span>}
            <input ref={profilePhotoInput} className="visually-hidden" type="file" accept="image/*" aria-label="Pilih foto profil" onChange={(event) => {
              handleImageChange("profile", event.target.files?.[0]);
              event.target.value = "";
            }} />
            <button type="button" className="profile-avatar-edit" aria-label={t("Ubah foto profil")} title={t("Ubah foto profil")} onClick={() => profilePhotoInput.current?.click()} disabled={uploadingImage === "profile"}>
              {uploadingImage === "profile" ? <span className="button-spinner" /> : <Camera size={15} />}
            </button>
            {profileImage && <button type="button" className="profile-avatar-remove" aria-label={t("Hapus foto profil")} title={t("Hapus foto profil")} onClick={() => void removeImage("profile")} disabled={uploadingImage === "profile"}><Trash2 size={13} /></button>}
          </div>
          <div className="profile-identity">
            <h2>{displayName || t("Nama belum diatur")}</h2>
            <p>
              <Mail size={14} />
              <span>{profile.email || authUser.email || t("Email tidak tersedia")}</span>
              {(profile.email || authUser.email) && (
                <a
                  className="profile-email-link"
                  href={createZohoMailComposeUrl(profile.email || authUser.email || "")}
                  target="_blank"
                  rel="noreferrer"
                >
                  {t("Buka Zoho Mail")}
                </a>
              )}
            </p>
            <div className="profile-identity-badges">
              <span className="profile-chip"><UsersRound size={13} />{audience === "owner" ? t("Owner") : profile.role || "Staff"}</span>
              {profile.title && <span className="profile-chip">{profile.title}</span>}
            </div>
          </div>
          <div className="profile-joined"><span>{t("Bergabung sejak")}</span><strong>{formatDate(profile.createdAt, t("Belum tersedia"))}</strong></div>
        </div>
      </section>

      {audience === "staff" && activityError && <div className="inline-notice" role="alert"><Activity size={16} />Aktivitas tidak dapat dimuat. {activityError}</div>}
      {audience === "staff" && <section className="profile-metric-grid" aria-label={t("Ringkasan aktivitas")}>
        {metrics.map(({ label, value, icon: Icon, tone }) => (
          <article className={`profile-metric-card glass-panel ${tone}`} key={label}>
            <span className="profile-metric-icon"><Icon size={17} /></span>
            <strong>{activityLoading ? "—" : value}</strong>
            <span>{label}</span>
          </article>
        ))}
      </section>}

      <div className="profile-content-grid">
        <section className="form-panel glass-panel profile-panel">
          <div className="form-panel-heading">
            <span className="form-heading-icon"><UserRound size={19} /></span>
            <div><h2>{t("Informasi pribadi")}</h2><p className="muted">{t("Perbarui kontak dan detail profil Anda.")}</p></div>
          </div>
          <form onSubmit={(event) => void saveProfile(event)}>
            <div className="form-grid">
              {audience === "owner" && <div className="form-field form-field-wide">
                <label className="field-label" htmlFor="profile-name">{t("Nama lengkap")}</label>
                <input id="profile-name" className="text-input" value={form.name} onChange={(event) => updateField("name", event.target.value)} maxLength={100} required />
              </div>}
              <div className="form-field">
                <label className="field-label" htmlFor="profile-title">{t("Titel / ringkasan profesional")}</label>
                <input id="profile-title" className="text-input" value={form.title} onChange={(event) => updateField("title", event.target.value)} maxLength={100} placeholder="Contoh: Teknisi perangkat seluler" />
              </div>
              <div className="form-field">
                <label className="field-label" htmlFor="profile-whatsapp">{t("Nomor WhatsApp")}</label>
                <input id="profile-whatsapp" className="text-input" type="tel" value={form.whatsapp} onChange={(event) => updateField("whatsapp", event.target.value)} maxLength={30} placeholder="08xxxxxxxxxx" />
              </div>
              <div className="form-field form-field-wide">
                <label className="field-label" htmlFor="profile-address">{t("Alamat")}</label>
                <textarea id="profile-address" className="text-input text-area" rows={3} value={form.address} onChange={(event) => updateField("address", event.target.value)} maxLength={500} placeholder="Alamat domisili" />
              </div>
              <div className="form-field">
                <label className="field-label" htmlFor="profile-birth-date">{t("Tanggal lahir")}</label>
                <div className="input-with-icon"><Cake size={16} /><input id="profile-birth-date" className="text-input" type="date" value={form.birthDate} onChange={(event) => updateField("birthDate", event.target.value)} /></div>
              </div>
            </div>

            <div className="profile-subsection">
              <div className="profile-subsection-heading"><div><h3>{t("Kontak darurat")}</h3><p className="muted">{t("Hanya digunakan bila ada keperluan mendesak.")}</p></div><ShieldCheck size={17} /></div>
              <div className="form-grid">
                <div className="form-field">
                  <label className="field-label" htmlFor="profile-emergency-name">{t("Nama kontak")}</label>
                  <input id="profile-emergency-name" className="text-input" value={form.emergencyContactName} onChange={(event) => updateField("emergencyContactName", event.target.value)} maxLength={100} placeholder="Nama keluarga atau kontak tepercaya" />
                </div>
                <div className="form-field">
                  <label className="field-label" htmlFor="profile-emergency-phone">{t("Nomor kontak darurat")}</label>
                  <input id="profile-emergency-phone" className="text-input" type="tel" value={form.emergencyContactPhone} onChange={(event) => updateField("emergencyContactPhone", event.target.value)} maxLength={30} placeholder="08xxxxxxxxxx" />
                </div>
              </div>
            </div>

            <div className="profile-subsection">
              <div className="profile-subsection-heading">
                <div><h3>{t("Media sosial")}</h3><p className="muted">{t("Tambahkan hingga enam akun sosial atau portofolio.")}</p></div>
                <button type="button" className="secondary-button compact-button" onClick={addSocialLink} disabled={form.socialLinks.length >= 6}><Plus size={14} />{t("Tambah")}</button>
              </div>
              {form.socialLinks.length === 0 ? (
                <div className="profile-social-empty"><Link2 size={16} />{t("Belum ada akun media sosial ditambahkan.")}</div>
              ) : (
                <div className="profile-social-list">
                  <datalist id="profile-social-platforms">{SOCIAL_PLATFORMS.map((platform) => <option value={platform} key={platform} />)}</datalist>
                  {form.socialLinks.map((link, index) => (
                    <div className="profile-social-row" key={`social-${index}`}>
                      <div className="form-field">
                        <label className="field-label" htmlFor={`profile-social-platform-${index}`}>{t("Platform")}</label>
                        <input id={`profile-social-platform-${index}`} className="text-input" list="profile-social-platforms" value={link.platform} onChange={(event) => updateSocialLink(index, "platform", event.target.value)} maxLength={40} placeholder="Instagram, TikTok..." />
                      </div>
                      <div className="form-field">
                        <label className="field-label" htmlFor={`profile-social-url-${index}`}>{t("Username atau tautan")}</label>
                        <input id={`profile-social-url-${index}`} className="text-input" value={link.url} onChange={(event) => updateSocialLink(index, "url", event.target.value)} maxLength={200} placeholder="@username atau https://..." />
                      </div>
                      <button type="button" className="icon-button profile-social-remove" aria-label={`Hapus ${link.platform}`} onClick={() => removeSocialLink(index)}><Trash2 size={15} /></button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="form-actions profile-save-actions">
              <span className="form-security-note"><ShieldCheck size={14} />{audience === "staff" ? t("Ditetapkan oleh Owner.") : t("Informasi profil disinkronkan dengan akun Anda.")}</span>
              <button type="submit" className="primary-button" disabled={savingProfile}>
                {savingProfile ? <span className="button-spinner" /> : <Check size={16} />}
                {savingProfile ? t("Menyimpan...") : t("Simpan profil")}
              </button>
            </div>
          </form>
        </section>

        <div className="profile-side-stack">
          <section className="glass-panel profile-panel profile-work-card">
            <div className="profile-panel-heading"><span className="form-heading-icon"><ShieldCheck size={18} /></span><div><h2>{t("Informasi pekerjaan")}</h2><p className="muted">{t("Ditetapkan oleh Owner.")}</p></div></div>
            <div className="profile-detail-list">
              <div><span>{t("Nama lengkap")}</span><strong>{displayName || t("Belum tersedia")}</strong></div>
              <div><span>{t("Jabatan / peran")}</span><strong>{audience === "owner" ? t("Owner") : profile.role || "Staff"}</strong></div>
              <div><span>{t("Email akun")}</span><strong>{profile.email || authUser.email || t("Belum tersedia")}</strong></div>
            </div>
          </section>

          <section className="glass-panel profile-panel profile-security-card">
            <div className="profile-panel-heading"><span className="form-heading-icon"><KeyRound size={18} /></span><div><h2>{t("Keamanan akun")}</h2><p className="muted">{t("Ganti kata sandi akun secara mandiri.")}</p></div></div>
            <form className="profile-password-form" onSubmit={(event) => void changePassword(event)}>
              <div className="form-field">
                <label className="field-label" htmlFor="profile-current-password">{t("Kata sandi saat ini")}</label>
                <PasswordInput id="profile-current-password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required />
              </div>
              <div className="form-field">
                <label className="field-label" htmlFor="profile-new-password">{t("Kata sandi baru")}</label>
                <PasswordInput id="profile-new-password" autoComplete="new-password" minLength={6} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required />
              </div>
              <div className="form-field">
                <label className="field-label" htmlFor="profile-confirm-password">{t("Ulangi kata sandi baru")}</label>
                <PasswordInput id="profile-confirm-password" autoComplete="new-password" minLength={6} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required />
              </div>
              <p className="profile-security-note">{t("Kata sandi minimal 6 karakter. Anda akan diminta memasukkan kata sandi saat ini untuk verifikasi.")}</p>
              <button type="submit" className="secondary-button profile-password-submit" disabled={changingPassword}>
                {changingPassword ? <span className="button-spinner" /> : <KeyRound size={15} />}
                {changingPassword ? t("Memverifikasi...") : t("Ganti kata sandi")}
              </button>
            </form>
          </section>
        </div>
      </div>

      {audience === "staff" && <section className="profile-activity-panel glass-panel">
        <div className="profile-panel-heading"><span className="form-heading-icon"><Activity size={18} /></span><div><h2>{t("Ringkasan aktivitas")}</h2><p className="muted">{t("Diperbarui otomatis dari data presensi dan tugas.")}</p></div></div>
        <div className="profile-activity-grid">
          <div><span>{t("Perlu revisi")}</span><strong>{activityLoading ? "—" : activity.revisionTasks}</strong></div>
          <div><span>{t("Total catatan presensi")}</span><strong>{activityLoading ? "—" : activity.attendanceDates.length}</strong></div>
          <div><span>{t("Bergabung sejak")}</span><strong>{formatDate(profile.createdAt, t("Belum tersedia"))}</strong></div>
        </div>
        {!activityLoading && !activityError && activity.attendanceDates.length === 0 && activity.assignedTasks === 0 && (
          <p className="profile-activity-empty">{t("Belum ada riwayat presensi atau tugas yang tercatat.")}</p>
        )}
      </section>}
    </div>
  );
}
