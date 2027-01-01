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
const THEME_COLOR_STORAGE_KEY = "studyos_theme_color";
const THEME_COLOR_FOR_STORAGE_KEY = "studyos_theme_color_for";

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

function cssColorToHex(color: string): string | null {
  if (typeof document === "undefined" || !color) return null;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    // Verify the browser can actually parse this CSS color (e.g. oklch)
    ctx.fillStyle = "#010203";
    ctx.fillStyle = color;
    const first = ctx.fillStyle;
    ctx.fillStyle = "#fefdfc";
    ctx.fillStyle = color;
    const second = ctx.fillStyle;
    if (first !== second) return null;

    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    const toHex = (n: number) => n.toString(16).padStart(2, "0");
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  } catch {
    return null;
  }
}

export function syncThemeColorMeta(
  theme: DaisyTheme,
  mode: ResolvedColorMode
): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const fallback = mode === "dark" ? "#1d232a" : "#ffffff";

  const computed = window.getComputedStyle(root);
  const raw =
    computed.getPropertyValue("--color-base-100").trim() ||
    computed.getPropertyValue("--bg-card").trim();
  const resolved = (raw && cssColorToHex(raw)) || fallback;

  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.name = "theme-color";
    document.head.appendChild(meta);
  }
  meta.content = resolved;

  try {
    window.localStorage.setItem(THEME_COLOR_STORAGE_KEY, resolved);
    window.localStorage.setItem(THEME_COLOR_FOR_STORAGE_KEY, theme);
  } catch {
    // ignore storage errors
  }
}

export function applyTheme(theme: DaisyTheme): ResolvedColorMode {
  const mode: ResolvedColorMode = isDarkTheme(theme) ? "dark" : "light";
  if (typeof document !== "undefined") {
    const root = document.documentElement;
    root.setAttribute("data-theme", theme);
    root.setAttribute("data-mode", mode);
    root.style.colorScheme = mode;
    syncThemeColorMeta(theme, mode);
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
