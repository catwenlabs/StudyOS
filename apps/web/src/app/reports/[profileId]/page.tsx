"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { api, type ProfileReportResponse } from "@/lib/api";
import { ThemeToggle } from "@/components/theme/ThemeToggle";

export default function ProfileReportPage({
  params,
}: {
  params: Promise<{ profileId: string }>;
}) {
  const { profileId } = use(params);
  const [report, setReport] = useState<ProfileReportResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getProfileReport(profileId)
      .then(setReport)
      .catch((err) =>
        setError(err instanceof Error ? err.message : "加载报告失败")
      );
  }, [profileId]);

  if (error) {
    return (
      <main className="mx-auto max-w-3xl px-6 py-16 text-center text-red-600 dark:text-red-400">
        {error}
      </main>
    );
  }

  if (!report) {
    return (
      <main className="flex min-h-screen items-center justify-center text-sm text-[var(--text-secondary)]">
        正在加载学习报告...
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-5xl px-6 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/profiles"
            className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            ← 返回家庭档案
          </Link>
          <h1 className="mt-1 flex items-center gap-2 text-2xl font-semibold text-[var(--text-primary)]">
            <span>{report.profile.avatar}</span>
            <span>{report.profile.name} 的学习成长报告</span>
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Link
            href="/"
            className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
          >
            返回工作台
          </Link>
        </div>
      </div>

      {/* Habit Summary */}
      {report.habitProfile && (
        <section className="mb-6 rounded-2xl border border-blue-200 bg-blue-50/50 p-6 dark:border-blue-900/60 dark:bg-blue-950/35">
          <h2 className="text-sm font-semibold text-blue-900 dark:text-blue-200">
            AI 沉淀的学习习性画像
          </h2>
          <p className="mt-2 text-sm text-[var(--text-primary)]">
            {report.habitProfile.summaryForUser}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {(report.habitProfile.interestAnchorsJson ?? []).map((tag) => (
              <span
                key={tag}
                className="rounded-full bg-[var(--bg-card)] px-3 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300"
              >
                兴趣锚点：{tag}
              </span>
            ))}
          </div>
        </section>
      )}

      {/* Goals Progress */}
      <section className="mb-6 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-xs">
        <h2 className="text-base font-semibold text-[var(--text-primary)]">
          学习目标与薄弱节点
        </h2>
        {report.goals.length === 0 ? (
          <p className="mt-3 text-sm text-[var(--text-secondary)]">暂无学习目标记录。</p>
        ) : (
          <div className="mt-4 space-y-4">
            {report.goals.map((g) => (
              <div
                key={g.id}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] p-4"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[var(--text-primary)]">{g.title}</span>
                  <span className="text-xs font-medium text-[var(--accent)]">
                    已掌握 {g.masteredNodes} / {g.totalNodes}
                  </span>
                </div>
                {g.weakNodes.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {g.weakNodes.map((w) => (
                      <span
                        key={w.id}
                        className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                      >
                        需巩固：{w.title} ({w.masteryScore}%)
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Recent Sessions */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-xs">
        <h2 className="text-base font-semibold text-[var(--text-primary)]">
          最近微课堂记录
        </h2>
        {report.recentSessions.length === 0 ? (
          <p className="mt-3 text-sm text-[var(--text-secondary)]">暂无微课堂学习记录。</p>
        ) : (
          <div className="mt-4 space-y-3">
            {report.recentSessions.map((s) => (
              <div
                key={s.id}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] p-4"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-[var(--text-primary)]">
                      {s.nodeTitle}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">{s.goalTitle}</p>
                  </div>
                  <span className="rounded-full bg-[var(--bg-elevated)] px-2.5 py-0.5 text-xs text-[var(--text-secondary)]">
                    {s.status === "COMPLETED" ? "已完成" : "学习中"}
                  </span>
                </div>
                {s.summaryMarkdown && (
                  <p className="mt-2 text-xs text-[var(--text-secondary)]">
                    {s.summaryMarkdown}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
