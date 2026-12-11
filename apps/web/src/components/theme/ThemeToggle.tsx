"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "./ThemeProvider";
import type { ThemeMode } from "@/lib/theme";

const OPTIONS: Array<{
  value: ThemeMode;
  label: string;
  shortLabel: string;
  Icon: typeof Sun;
}> = [
  { value: "light", label: "浅色模式", shortLabel: "浅色", Icon: Sun },
  { value: "dark", label: "深色模式", shortLabel: "深色", Icon: Moon },
  { value: "system", label: "跟随系统", shortLabel: "系统", Icon: Monitor },
];

interface ThemeToggleProps {
  /** "segmented" renders a 3-button pill; "cycle" renders a single compact button. */
  variant?: "segmented" | "cycle";
  /** Show text labels alongside icons in segmented mode (useful in mobile menus). */
  showLabels?: boolean;
  className?: string;
}

export function ThemeToggle({
  variant = "segmented",
  showLabels = false,
  className = "",
}: ThemeToggleProps) {
  const { mode, mounted, setMode, cycleMode } = useTheme();

  if (variant === "cycle") {
    const activeOpt =
      OPTIONS.find((o) => o.value === (mounted ? mode : "system")) ?? OPTIONS[2];
    const ActiveIcon = activeOpt.Icon;

    return (
      <button
        type="button"
        onClick={cycleMode}
        title={mounted ? `主题：${activeOpt.label}（点击切换）` : "切换主题"}
        aria-label={mounted ? `当前${activeOpt.label}，点击切换主题` : "切换主题"}
        className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-page)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)] ${className}`}
      >
        <ActiveIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
        {showLabels && (
          <span>{mounted ? activeOpt.shortLabel : "主题"}</span>
        )}
      </button>
    );
  }

  return (
    <div
      role="group"
      aria-label="外观主题"
      className={`inline-flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-page)] p-0.5 ${className}`}
    >
      {OPTIONS.map(({ value, label, shortLabel, Icon }) => {
        const isActive = mounted && mode === value;
        return (
          <button
            key={value}
            type="button"
            onClick={() => setMode(value)}
            title={label}
            aria-label={label}
            aria-pressed={isActive}
            className={`inline-flex items-center justify-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition ${
              isActive
                ? "bg-[var(--bg-card)] text-[var(--accent)] shadow-xs ring-1 ring-[var(--border-subtle)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {showLabels && <span>{shortLabel}</span>}
          </button>
        );
      })}
    </div>
  );
}
