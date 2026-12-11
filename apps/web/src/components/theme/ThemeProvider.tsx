"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  applyThemeMode,
  DARK_MEDIA_QUERY,
  getStoredThemeMode,
  isThemeMode,
  readDomTheme,
  saveThemeMode,
  THEME_STORAGE_KEY,
  type ResolvedTheme,
  type ThemeMode,
} from "@/lib/theme";

interface ThemeContextValue {
  mode: ThemeMode;
  resolvedTheme: ResolvedTheme;
  mounted: boolean;
  setMode: (mode: ThemeMode) => void;
  cycleMode: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const MODE_ORDER: ThemeMode[] = ["light", "dark", "system"];

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  // Always start with deterministic SSR-safe defaults to prevent hydration mismatch.
  const [mode, setModeState] = useState<ThemeMode>("system");
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>("light");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const initialMode = getStoredThemeMode();
    const initialResolved = applyThemeMode(initialMode);
    setModeState(initialMode);
    setResolvedTheme(initialResolved);
    setMounted(true);

    const mediaQuery =
      typeof window.matchMedia === "function"
        ? window.matchMedia(DARK_MEDIA_QUERY)
        : null;

    const handleMediaChange = () => {
      const currentMode = getStoredThemeMode();
      if (currentMode === "system") {
        const nextResolved = applyThemeMode("system");
        setResolvedTheme(nextResolved);
      }
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== THEME_STORAGE_KEY) return;
      const nextMode: ThemeMode = isThemeMode(event.newValue)
        ? event.newValue
        : "system";
      const nextResolved = applyThemeMode(nextMode);
      setModeState(nextMode);
      setResolvedTheme(nextResolved);
    };

    if (mediaQuery) {
      if (typeof mediaQuery.addEventListener === "function") {
        mediaQuery.addEventListener("change", handleMediaChange);
      } else if (typeof mediaQuery.addListener === "function") {
        mediaQuery.addListener(handleMediaChange);
      }
    }
    window.addEventListener("storage", handleStorage);

    return () => {
      if (mediaQuery) {
        if (typeof mediaQuery.removeEventListener === "function") {
          mediaQuery.removeEventListener("change", handleMediaChange);
        } else if (typeof mediaQuery.removeListener === "function") {
          mediaQuery.removeListener(handleMediaChange);
        }
      }
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const setMode = useCallback((nextMode: ThemeMode) => {
    saveThemeMode(nextMode);
    const nextResolved = applyThemeMode(nextMode);
    setModeState(nextMode);
    setResolvedTheme(nextResolved);
  }, []);

  const cycleMode = useCallback(() => {
    setModeState((prev) => {
      const next = MODE_ORDER[(MODE_ORDER.indexOf(prev) + 1) % MODE_ORDER.length];
      saveThemeMode(next);
      const nextResolved = applyThemeMode(next);
      setResolvedTheme(nextResolved);
      return next;
    });
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      mode,
      resolvedTheme,
      mounted,
      setMode,
      cycleMode,
    }),
    [mode, resolvedTheme, mounted, setMode, cycleMode]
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
 * Runtime observer on <html data-mode> for visualization libraries
 * (ECharts, React Flow, Mermaid) so they always stay in sync with DOM state.
 */
export function useIsDarkMode(): boolean {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    const sync = () => setIsDark(readDomTheme() === "dark");
    sync();

    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-mode"],
    });
    return () => observer.disconnect();
  }, []);

  return isDark;
}
