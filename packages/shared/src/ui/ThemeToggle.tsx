import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { useLanguage } from "../i18n/LanguageProvider";

type Theme = "light" | "dark";

export function ThemeToggle() {
  const { t } = useLanguage();
  const [theme, setTheme] = useState<Theme>(() => {
    const savedTheme = localStorage.getItem("wawancellcomp-theme");
    return savedTheme === "light" ? "light" : "dark";
  });

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    localStorage.setItem("wawancellcomp-theme", theme);
  }, [theme]);

  const Icon = theme === "dark" ? Sun : Moon;
  return (
    <button
      type="button"
      className="icon-button"
      aria-label={t(theme === "dark" ? "Aktifkan mode terang" : "Aktifkan mode gelap")}
      onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
    >
      <Icon size={18} />
    </button>
  );
}
