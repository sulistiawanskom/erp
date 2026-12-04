import { useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import { ArrowRight, LockKeyhole, Smartphone } from "lucide-react";
import { useAuth } from "../auth/AuthProvider";
import { PasswordInput } from "./PasswordInput";
import { ThemeToggle } from "./ThemeToggle";
import { LanguageToggle } from "./LanguageToggle";
import { useLanguage } from "../i18n/LanguageProvider";

interface LoginPageProps {
  audience: "owner" | "staff";
  subtitle: string;
}

export function LoginPage({ audience, subtitle }: LoginPageProps) {
  const { login, startDemo } = useAuth();
  const { t } = useLanguage();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await login(email, password);
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : "Login gagal. Silakan coba lagi.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="login-layout">
      <div className="login-glow login-glow-one" />
      <div className="login-glow login-glow-two" />
      <header className="login-topbar">
        <a className="brand-lockup" href="#" aria-label="Wawancellcomp">
          <span className="brand-mark"><Smartphone size={19} /></span>
          <span>WAWAN<span className="brand-accent">CELL</span></span>
        </a>
        <div className="topbar-actions"><LanguageToggle /><ThemeToggle /></div>
      </header>

      <motion.section
        className="login-card glass-panel"
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45 }}
      >
        <div className="eyebrow"><span className="status-dot" /> {t(audience === "owner" ? "PORTAL OWNER" : "PORTAL STAFF")}</div>
        <h1>{t("Selamat datang")}<span className="brand-accent">.</span></h1>
        <p className="muted">{t(subtitle)}</p>
        <form className="login-form" onSubmit={handleSubmit}>
          <label className="field-label" htmlFor={`${audience}-email`}>{t("Email")}</label>
          <input
            id={`${audience}-email`}
            className="text-input"
            type="email"
            autoComplete="username"
            placeholder={t("nama@email.com")}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
          <label className="field-label" htmlFor={`${audience}-password`}>{t("Kata sandi")}</label>
          <PasswordInput
            id={`${audience}-password`}
            autoComplete="current-password"
            placeholder={t("Masukkan kata sandi")}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="primary-button login-submit" type="submit" disabled={submitting}>
            <LockKeyhole size={17} />
            {submitting ? t("Memverifikasi...") : t("Masuk ke akun")}
            {!submitting && <ArrowRight size={17} className="button-end-icon" />}
          </button>
        </form>
        <div className="login-demo-divider"><span>{t("atau")}</span></div>
        <button type="button" className="secondary-button login-demo-button" onClick={() => startDemo(audience)}>
          {t("Jelajahi demo tamu")}
        </button>
        <p className="login-footnote">{t("Demo hanya menggunakan data contoh lokal dan tidak menyimpan perubahan.")}</p>
        <p className="login-footnote">{t("Akses hanya diberikan oleh administrator Wawancellcomp.")}</p>
      </motion.section>
      <footer className="login-footer">Wawancellcomp <span>·</span> Sistem operasional</footer>
    </main>
  );
}
