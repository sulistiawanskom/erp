import { useLanguage } from "../i18n/LanguageProvider";
import "./language-toggle.css";

export function LanguageToggle() {
  const { language, setLanguage } = useLanguage();

  return (
    <div className="language-toggle" role="group" aria-label="Language">
      <button type="button" className={language === "en" ? "language-active" : ""} aria-pressed={language === "en"} onClick={() => setLanguage("en")}>EN</button>
      <button type="button" className={language === "id" ? "language-active" : ""} aria-pressed={language === "id"} onClick={() => setLanguage("id")}>ID</button>
    </div>
  );
}
