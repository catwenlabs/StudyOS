import { memo, useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type {
  ClassroomDiscussionMessageDto,
  MistakeRecordDto,
} from "@studyos/protocol";

const REMARK_PLUGINS = [remarkGfm];

interface PanelProps {
  nodeTitle: string;
  mistakes: MistakeRecordDto[];
  messages: ClassroomDiscussionMessageDto[];
  streaming: boolean;
  streamingReply: string;
  clearing: boolean;
  error: string | null;
  onAsk: (question: string) => void;
  onClear: () => void;
}

export function PostClassDiscussionPanel({
  nodeTitle,
  mistakes,
  messages,
  streaming,
  streamingReply,
  clearing,
  error,
  onAsk,
  onClear,
}: PanelProps) {
  const quickPrompts = useMemo(() => {
    const prompts: string[] = [];
    if (mistakes.length > 0) {
      prompts.push("帮我复盘一下刚才课上答错或不太稳的地方");
    }
    prompts.push(`把「${nodeTitle}」的核心概念换个生活例子再讲一遍`);
    prompts.push("这节课最容易和什么概念搞混？帮我对比一下");
    if (prompts.length < 3) {
      prompts.push("刚才我回答得比较仓促，能帮我看看哪里理解还不够深吗？");
    }
    return prompts.slice(0, 3);
  }, [mistakes.length, nodeTitle]);

  return (
    <section
      id="discussion"
      className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3.5 shadow-xs sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              💬 课后自由讨论
            </h3>
            <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--accent)]">
              已带本节讲解、题目与你的作答
            </span>
          </div>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            还有没吃透的概念或答得仓促的地方？直接用底部输入框追问，不影响评分与进度。
          </p>
        </div>

        {messages.length > 0 && (
          <button
            type="button"
            onClick={onClear}
            disabled={clearing || streaming}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-page)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-40"
          >
            {clearing ? "清空中..." : "清空讨论"}
          </button>
        )}
      </div>

      {messages.length === 0 && !streamingReply && !streaming && (
        <div className="mt-3 flex flex-wrap gap-2">
          {quickPrompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={streaming}
              onClick={() => onAsk(prompt)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-1.5 text-left text-xs text-[var(--text-secondary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-50"
            >
              {prompt}
            </button>
          ))}
        </div>
      )}

      {(messages.length > 0 || streamingReply || streaming) && (
        <div className="mt-3.5 space-y-3 border-t border-[var(--border-subtle)] pt-3.5">
          {messages.map((msg) =>
            msg.role === "USER" ? (
              <div key={msg.id} className="flex justify-end">
                <div className="max-w-[88%] rounded-2xl rounded-br-sm bg-[var(--accent-solid)] px-3.5 py-2.5 text-sm leading-relaxed text-white shadow-xs sm:max-w-[82%]">
                  {msg.contentMarkdown}
                </div>
              </div>
            ) : (
              <div key={msg.id} className="flex justify-start">
                <div className="w-full max-w-full space-y-2 rounded-2xl rounded-bl-sm bg-[var(--bg-page)] px-3.5 py-2.5 text-sm leading-relaxed text-[var(--text-primary)] sm:w-auto sm:max-w-[92%] sm:px-4 sm:py-3">
                  <ReactMarkdown
                    remarkPlugins={REMARK_PLUGINS}
                    components={{
                      p: ({ children }) => (
                        <p className="leading-relaxed">{children}</p>
                      ),
                      ul: ({ children }) => (
                        <ul className="list-disc space-y-1 pl-5">{children}</ul>
                      ),
                      ol: ({ children }) => (
                        <ol className="list-decimal space-y-1 pl-5">
                          {children}
                        </ol>
                      ),
                      code: ({ children, className }) => {
                        const isBlock = Boolean(className);
                        return isBlock ? (
                          <code className="block overflow-x-auto rounded-lg bg-[var(--bg-elevated)] p-3 font-mono text-xs">
                            {children}
                          </code>
                        ) : (
                          <code className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-xs text-[var(--accent)]">
                            {children}
                          </code>
                        );
                      },
                      blockquote: ({ children }) => (
                        <blockquote className="border-l-2 border-[var(--accent)] pl-3 text-[var(--text-secondary)]">
                          {children}
                        </blockquote>
                      ),
                    }}
                  >
                    {msg.contentMarkdown}
                  </ReactMarkdown>
                </div>
              </div>
            )
          )}

          {streaming && (
            <div className="flex justify-start">
              <div className="w-full max-w-full space-y-2 rounded-2xl rounded-bl-sm bg-[var(--bg-page)] px-3.5 py-2.5 text-sm leading-relaxed text-[var(--text-primary)] sm:w-auto sm:max-w-[92%] sm:px-4 sm:py-3">
                {streamingReply ? (
                  <ReactMarkdown remarkPlugins={REMARK_PLUGINS}>
                    {streamingReply}
                  </ReactMarkdown>
                ) : (
                  <span className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--accent)]" />
                    助教正在结合本节课堂记录思考回答...
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {error && (
        <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </p>
      )}
    </section>
  );
}

interface DiscussionComposerProps {
  sending: boolean;
  onSubmit: (message: string) => void;
}

export const DiscussionComposer = memo(function DiscussionComposer({
  sending,
  onSubmit,
}: DiscussionComposerProps) {
  const [input, setInput] = useState("");

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || sending) return;
    setInput("");
    onSubmit(trimmed);
  }

  return (
    <footer className="sticky bottom-0 border-t border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 pt-2.5 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-6 sm:py-3">
      <form
        onSubmit={handleFormSubmit}
        className="mx-auto flex max-w-6xl items-center gap-2 sm:gap-3"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={sending}
          placeholder="💬 课后自由提问：哪题没太懂，或换个例子再讲讲..."
          className="min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3.5 py-2.5 text-sm outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] sm:px-4 sm:py-3"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="shrink-0 rounded-xl bg-[var(--accent-solid)] px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-40 sm:px-6 sm:py-3"
        >
          {sending ? "回复中" : "提问"}
        </button>
      </form>
    </footer>
  );
});
