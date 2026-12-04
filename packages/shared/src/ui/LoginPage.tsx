import { useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import { ArrowRight, LockKeyhole, Smartphone } from "lucide-react";
import { useAuth } from "../auth/AuthProvider";
import { ThemeToggle } from "./ThemeToggle";

interface LoginPageProps {
  audience: "owner" | "staff";
  subtitle: string;
}

export function LoginPage({ audience, subtitle }: LoginPageProps) {
  const { login } = useAuth();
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
        <ThemeToggle />
      </header>

      <motion.section
        className="login-card glass-panel"
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45 }}
      >
        <div className="eyebrow"><span className="status-dot" /> PORTAL {audience.toUpperCase()}</div>
        <h1>Selamat datang<span className="brand-accent">.</span></h1>
        <p className="muted">{subtitle}</p>
        <form className="login-form" onSubmit={handleSubmit}>
          <label className="field-label" htmlFor={`${audience}-email`}>Email</label>
          <input
            id={`${audience}-email`}
            className="text-input"
            type="email"
            autoComplete="username"
            placeholder="nama@email.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
          <label className="field-label" htmlFor={`${audience}-password`}>Kata sandi</label>
          <input
            id={`${audience}-password`}
            className="text-input"
            type="password"
            autoComplete="current-password"
            placeholder="Masukkan kata sandi"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="primary-button login-submit" type="submit" disabled={submitting}>
            <LockKeyhole size={17} />
            {submitting ? "Memverifikasi..." : "Masuk ke akun"}
            {!submitting && <ArrowRight size={17} className="button-end-icon" />}
          </button>
        </form>
        <p className="login-footnote">Akses hanya diberikan oleh administrator Wawancellcomp.</p>
      </motion.section>
      <footer className="login-footer">Wawancellcomp <span>·</span> Sistem operasional</footer>
    </main>
  );
}
