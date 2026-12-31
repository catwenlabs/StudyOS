import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  applyTheme,
  getStoredTheme,
  isDaisyTheme,
  isDarkTheme,
  readDomColorMode,
  saveTheme,
  THEME_STORAGE_KEY,
  type DaisyTheme,
  type ResolvedColorMode,
} from "@/lib/theme";

interface ThemeContextValue {
  theme: DaisyTheme;
  colorMode: ResolvedColorMode;
  isDark: boolean;
  mounted: boolean;
  setTheme: (theme: DaisyTheme) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<DaisyTheme>("light");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const initial = getStoredTheme();
    applyTheme(initial);
    setThemeState(initial);
    setMounted(true);

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== THEME_STORAGE_KEY) return;
      const next = isDaisyTheme(event.newValue) ? event.newValue : getStoredTheme();
      applyTheme(next);
      setThemeState(next);
    };

    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const setTheme = useCallback((nextTheme: DaisyTheme) => {
    saveTheme(nextTheme);
    applyTheme(nextTheme);
    setThemeState(nextTheme);
  }, []);

  const isDark = isDarkTheme(theme);
  const colorMode: ResolvedColorMode = isDark ? "dark" : "light";

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      colorMode,
      isDark,
      mounted,
      setTheme,
    }),
    [theme, colorMode, isDark, mounted, setTheme]
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used within ThemeProvider");
  }
  return ctx;
}

/**
 * Runtime observer on <html data-mode / data-theme> for visualization libraries
 * (ECharts, React Flow, Mermaid) so they always stay in sync with DOM state.
 */
export function useIsDarkMode(): boolean {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    const sync = () => setIsDark(readDomColorMode() === "dark");
    sync();

    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-mode", "data-theme"],
    });
    return () => observer.disconnect();
  }, []);

  return isDark;
}
