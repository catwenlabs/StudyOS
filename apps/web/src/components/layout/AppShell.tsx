"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home } from "lucide-react";
import { ThemeToggle } from "@/components/theme/ThemeToggle";

const EXCLUDED_PATHS = new Set(["/", "/login", "/register"]);

const QUICK_NAV = [
  { href: "/habits", label: "学习画像" },
  { href: "/settings", label: "模型设置" },
  { href: "/profiles", label: "学习档案" },
];

function getSectionLabel(pathname: string): string | null {
  if (pathname.startsWith("/goals/")) return "课程大纲";
  if (pathname.startsWith("/classroom/")) return "微课堂";
  if (pathname.startsWith("/habits")) return "学习画像";
  if (pathname.startsWith("/settings")) return "模型设置";
  if (pathname.startsWith("/profiles")) return "学习档案";
  if (pathname.startsWith("/reports/")) return "学习报告";
  return null;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  if (!pathname || EXCLUDED_PATHS.has(pathname)) {
    return <>{children}</>;
  }

  const sectionLabel = getSectionLabel(pathname);

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 h-14 border-b border-[var(--border-subtle)] bg-[var(--bg-card)]/95 backdrop-blur">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            <Link
              href="/"
              aria-label="返回首页"
              title="返回首页"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-page)] text-[var(--text-primary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)] sm:w-auto sm:gap-1.5 sm:px-2.5"
            >
              <Home className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden text-xs font-medium sm:inline">首页</span>
            </Link>
            <Link
              href="/"
              className="shrink-0 text-base font-bold tracking-tight text-[var(--accent)] sm:text-lg"
            >
              StudyOS
            </Link>
            {sectionLabel && (
              <>
                <span
                  className="shrink-0 text-[var(--border-strong)]"
                  aria-hidden="true"
                >
                  /
                </span>
                <span className="truncate text-sm font-medium text-[var(--text-secondary)]">
                  {sectionLabel}
                </span>
              </>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <nav
              aria-label="快捷导航"
              className="hidden items-center gap-1 md:flex"
            >
              {QUICK_NAV.map((item) => {
                const isActive =
                  pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                      isActive
                        ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-page)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
            <ThemeToggle variant="cycle" className="md:hidden" />
            <ThemeToggle className="hidden md:inline-flex" />
          </div>
        </div>
      </header>
      {children}
    </div>
  );
}
