"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { api, type ProfileReportResponse } from "@/lib/api";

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
      <main className="mx-auto max-w-3xl px-6 py-16 text-center text-red-600">
        {error}
      </main>
    );
  }

  if (!report) {
    return (
      <main className="flex min-h-screen items-center justify-center text-sm text-slate-500">
        正在加载学习报告...
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-5xl px-6 py-8">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <Link
            href="/profiles"
            className="text-xs text-slate-500 hover:text-slate-900"
          >
            ← 返回家庭档案
          </Link>
          <h1 className="mt-1 flex items-center gap-2 text-2xl font-semibold text-slate-900">
            <span>{report.profile.avatar}</span>
            <span>{report.profile.name} 的学习成长报告</span>
          </h1>
        </div>
        <Link
          href="/"
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          返回工作台
        </Link>
      </div>

      {/* Habit Summary */}
      {report.habitProfile && (
        <section className="mb-6 rounded-2xl border border-blue-200 bg-blue-50/50 p-6">
          <h2 className="text-sm font-semibold text-blue-900">
            AI 沉淀的学习习性画像
          </h2>
          <p className="mt-2 text-sm text-slate-800">
            {report.habitProfile.summaryForUser}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {(report.habitProfile.interestAnchorsJson ?? []).map((tag) => (
              <span
                key={tag}
                className="rounded-full bg-white px-3 py-1 text-xs font-medium text-emerald-700"
              >
                兴趣锚点：{tag}
              </span>
            ))}
          </div>
        </section>
      )}

      {/* Goals Progress */}
      <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="text-base font-semibold text-slate-900">
          学习目标与薄弱节点
        </h2>
        {report.goals.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">暂无学习目标记录。</p>
        ) : (
          <div className="mt-4 space-y-4">
            {report.goals.map((g) => (
              <div
                key={g.id}
                className="rounded-xl border border-slate-200 bg-slate-50/50 p-4"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900">{g.title}</span>
                  <span className="text-xs font-medium text-blue-700">
                    已掌握 {g.masteredNodes} / {g.totalNodes}
                  </span>
                </div>
                {g.weakNodes.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {g.weakNodes.map((w) => (
                      <span
                        key={w.id}
                        className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs text-amber-800"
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
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="text-base font-semibold text-slate-900">
          最近微课堂记录
        </h2>
        {report.recentSessions.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">暂无微课堂学习记录。</p>
        ) : (
          <div className="mt-4 space-y-3">
            {report.recentSessions.map((s) => (
              <div
                key={s.id}
                className="rounded-xl border border-slate-200 p-4"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {s.nodeTitle}
                    </p>
                    <p className="text-xs text-slate-500">{s.goalTitle}</p>
                  </div>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-600">
                    {s.status === "COMPLETED" ? "已完成" : "学习中"}
                  </span>
                </div>
                {s.summaryMarkdown && (
                  <p className="mt-2 text-xs text-slate-700">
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
