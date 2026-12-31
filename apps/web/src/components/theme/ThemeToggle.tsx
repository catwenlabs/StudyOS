import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Palette } from "lucide-react";
import { useTheme } from "./ThemeProvider";
import {
  DAISY_THEMES,
  formatThemeName,
  type DaisyTheme,
} from "@/lib/theme";

interface ThemeToggleProps {
  /** Compact mode hides the active theme label on narrow screens. */
  variant?: "segmented" | "cycle" | "compact";
  /** Always show the current theme label next to the palette icon. */
  showLabels?: boolean;
  /** Dropdown alignment relative to trigger button. */
  align?: "end" | "start";
  className?: string;
}

export function ThemePicker({
  variant,
  showLabels = false,
  align = "end",
  className = "",
}: ThemeToggleProps) {
  const { theme, mounted, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const isCompact = variant === "cycle" || variant === "compact";

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  function handleSelect(nextTheme: DaisyTheme) {
    setTheme(nextTheme);
    setOpen(false);
  }

  return (
    <div
      ref={containerRef}
      className={`relative inline-block text-left ${className}`}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="选择主题"
        title={mounted ? `当前主题：${formatThemeName(theme)}` : "选择主题"}
        className="btn btn-ghost btn-sm border border-base-300 bg-base-100/80 gap-1.5 font-medium"
      >
        <Palette className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        {(!isCompact || showLabels) && (
          <span className="max-w-[7.5rem] truncate text-xs">
            {mounted ? formatThemeName(theme) : "主题"}
          </span>
        )}
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 opacity-70 transition-transform ${
            open ? "rotate-180" : ""
          }`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="daisyUI 主题列表"
          className={`absolute top-full z-50 mt-2 w-64 max-h-96 overflow-y-auto rounded-box border border-base-300 bg-base-100 p-2 text-base-content shadow-xl ${
            align === "start" ? "left-0" : "right-0"
          }`}
        >
          <div className="mb-1.5 flex items-center justify-between px-2 py-1 text-xs font-semibold opacity-70">
            <span>外观主题</span>
            <span>{DAISY_THEMES.length} 套</span>
          </div>
          <div className="flex flex-col gap-1">
            {DAISY_THEMES.map((t) => {
              const isActive = mounted && theme === t;
              return (
                <button
                  key={t}
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  onClick={() => handleSelect(t)}
                  data-theme={t}
                  className={`flex w-full items-center justify-between gap-2 rounded-btn border px-2.5 py-2 text-left text-xs font-medium transition bg-base-100 text-base-content hover:bg-base-200 ${
                    isActive
                      ? "border-primary ring-1 ring-primary"
                      : "border-base-300/70"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-semibold">
                      {formatThemeName(t)}
                    </span>
                    {isActive && (
                      <Check
                        className="h-3.5 w-3.5 shrink-0 text-primary"
                        aria-hidden="true"
                      />
                    )}
                  </span>
                  <span
                    className="flex shrink-0 items-center gap-1"
                    aria-hidden="true"
                  >
                    <span className="h-2.5 w-2.5 rounded-full bg-base-content" />
                    <span className="h-2.5 w-2.5 rounded-full bg-primary" />
                    <span className="h-2.5 w-2.5 rounded-full bg-secondary" />
                    <span className="h-2.5 w-2.5 rounded-full bg-accent" />
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export const ThemeToggle = ThemePicker;
