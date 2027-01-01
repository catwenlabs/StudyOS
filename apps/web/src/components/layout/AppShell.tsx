import { Link, useRouterState } from "@tanstack/react-router";
import { ThemePicker } from "@/components/theme/ThemeToggle";

const EXCLUDED_PATHS = new Set(["/", "/login", "/register"]);

const QUICK_NAV = [
  { to: "/habits" as const, label: "学习画像" },
  { to: "/settings" as const, label: "模型设置" },
  { to: "/profiles" as const, label: "学习档案" },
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
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  if (!pathname || EXCLUDED_PATHS.has(pathname)) {
    return <>{children}</>;
  }

  const sectionLabel = getSectionLabel(pathname);

  return (
    <div className="min-h-screen bg-base-200 text-base-content">
      <header className="sticky top-0 z-30 border-b border-base-300 bg-base-100/95 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            <Link
              to="/"
              title="返回首页"
              className="shrink-0 text-lg font-bold tracking-tight text-primary transition hover:opacity-80"
            >
              StudyOS
            </Link>
            {sectionLabel && (
              <>
                <span
                  className="shrink-0 opacity-40"
                  aria-hidden="true"
                >
                  /
                </span>
                <span className="truncate text-sm font-medium text-base-content/75">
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
                  pathname === item.to || pathname.startsWith(`${item.to}/`);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`btn btn-sm ${
                      isActive
                        ? "btn-primary btn-soft"
                        : "btn-ghost text-base-content/80"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
            <ThemePicker variant="compact" className="md:hidden" />
            <ThemePicker className="hidden md:inline-block" />
          </div>
        </div>
      </header>
      {children}
    </div>
  );
}
