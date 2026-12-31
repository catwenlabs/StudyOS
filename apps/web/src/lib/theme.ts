export const DAISY_THEMES = [
  "light",
  "dark",
  "cupcake",
  "bumblebee",
  "emerald",
  "corporate",
  "synthwave",
  "retro",
  "cyberpunk",
  "valentine",
  "halloween",
  "garden",
  "forest",
  "aqua",
  "lofi",
  "pastel",
  "fantasy",
  "wireframe",
  "black",
  "luxury",
  "dracula",
  "cmyk",
  "autumn",
  "business",
  "acid",
  "lemonade",
  "night",
  "coffee",
  "winter",
  "dim",
  "nord",
  "sunset",
  "caramellatte",
  "abyss",
  "silk",
] as const;

export type DaisyTheme = (typeof DAISY_THEMES)[number];
export type ResolvedColorMode = "light" | "dark";

export const THEME_STORAGE_KEY = "studyos_theme";
const LEGACY_THEME_STORAGE_KEY = "studyos_theme_mode";

export const DARK_MEDIA_QUERY = "(prefers-color-scheme: dark)";

const DARK_THEMES = new Set<DaisyTheme>([
  "dark",
  "synthwave",
  "halloween",
  "forest",
  "aqua",
  "black",
  "luxury",
  "dracula",
  "business",
  "night",
  "coffee",
  "dim",
  "sunset",
  "abyss",
]);

const THEME_SET = new Set<string>(DAISY_THEMES);

export function isDaisyTheme(value: unknown): value is DaisyTheme {
  return typeof value === "string" && THEME_SET.has(value);
}

export function isDarkTheme(theme: DaisyTheme): boolean {
  return DARK_THEMES.has(theme);
}

export function getSystemDefaultTheme(): DaisyTheme {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return "light";
  }
  return window.matchMedia(DARK_MEDIA_QUERY).matches ? "dark" : "light";
}

export function getStoredTheme(): DaisyTheme {
  if (typeof window === "undefined") return "light";
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (isDaisyTheme(raw)) return raw;

    const legacy = window.localStorage.getItem(LEGACY_THEME_STORAGE_KEY);
    if (legacy === "light" || legacy === "dark") return legacy;

    return getSystemDefaultTheme();
  } catch {
    return "light";
  }
}

export function saveTheme(theme: DaisyTheme): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // ignore storage errors (e.g. private mode quota)
  }
}

export function applyTheme(theme: DaisyTheme): ResolvedColorMode {
  const mode: ResolvedColorMode = isDarkTheme(theme) ? "dark" : "light";
  if (typeof document !== "undefined") {
    const root = document.documentElement;
    root.setAttribute("data-theme", theme);
    root.setAttribute("data-mode", mode);
    root.style.colorScheme = mode;
  }
  return mode;
}

export function readDomColorMode(): ResolvedColorMode {
  if (typeof document === "undefined") return "light";
  const root = document.documentElement;
  const mode = root.getAttribute("data-mode");
  if (mode === "dark" || mode === "light") return mode;
  const theme = root.getAttribute("data-theme");
  return isDaisyTheme(theme) && isDarkTheme(theme) ? "dark" : "light";
}

export function formatThemeName(theme: DaisyTheme): string {
  if (theme === "cmyk") return "CMYK";
  if (theme === "lofi") return "Lo-Fi";
  if (theme === "caramellatte") return "Caramel Latte";
  return theme.charAt(0).toUpperCase() + theme.slice(1);
}
