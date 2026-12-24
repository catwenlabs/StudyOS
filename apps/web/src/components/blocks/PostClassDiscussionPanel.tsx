import { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type {
  ClassroomDiscussionMessageDto,
  MistakeRecordDto,
} from "@studyos/protocol";
import { api } from "@/lib/api";

const REMARK_PLUGINS = [remarkGfm];

interface Props {
  sessionId: string;
  nodeTitle: string;
  mistakes: MistakeRecordDto[];
  messages: ClassroomDiscussionMessageDto[];
  onMessagesChange: (next: ClassroomDiscussionMessageDto[]) => void;
}

export function PostClassDiscussionPanel({
  sessionId,
  nodeTitle,
  mistakes,
  messages,
  onMessagesChange,
}: Props) {
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [streamingReply, setStreamingReply] = useState("");
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listBottomRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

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

  useEffect(() => {
    if (messages.length > 0 || streamingReply) {
      listBottomRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [messages.length, streamingReply]);

  async function submitQuestion(rawText?: string) {
    const text = (rawText ?? input).trim();
    if (!text || streaming) return;

    setInput("");
    setError(null);
    setStreaming(true);
    setStreamingReply("");

    const tempUserId = `temp-user-${Date.now()}`;
    const optimisticUser: ClassroomDiscussionMessageDto = {
      id: tempUserId,
      sessionId,
      role: "USER",
      contentMarkdown: text,
      createdAt: new Date().toISOString(),
    };

    let currentList = [...messagesRef.current, optimisticUser];
    onMessagesChange(currentList);

    let receivedFinal = false;

    try {
      await api.sendDiscussionMessageSse(
        sessionId,
        { message: text },
        {
          onUserMessage: (savedUser) => {
            currentList = currentList.map((m) =>
              m.id === tempUserId ? savedUser : m
            );
            onMessagesChange(currentList);
          },
          onDelta: (delta) => {
            setStreamingReply((prev) => prev + delta);
          },
          onDone: (savedAssistant) => {
            receivedFinal = true;
            currentList = [...currentList, savedAssistant];
            onMessagesChange(currentList);
            setStreamingReply("");
          },
          onError: (payload) => {
            setError(payload.message);
          },
        }
      );

      if (!receivedFinal) {
        setStreamingReply("");
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "课后讨论发送失败，请稍后重试"
      );
      setStreamingReply("");
    } finally {
      setStreaming(false);
    }
  }

  async function onClear() {
    if (clearing || streaming || messages.length === 0) return;
    setClearing(true);
    setError(null);
    try {
      await api.clearDiscussionMessages(sessionId);
      onMessagesChange([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "清空记录失败");
    } finally {
      setClearing(false);
    }
  }

  return (
    <section
      id="discussion"
      className="mt-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              💬 课后自由讨论
            </h3>
            <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--accent)]">
              已带上本节讲解、题目与你的作答
            </span>
          </div>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            还有没完全吃透的概念、或刚才答得比较潦草的地方？随时追问，不会影响本节评分与进度。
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

      {messages.length === 0 && !streamingReply && (
        <div className="mt-4 flex flex-wrap gap-2">
          {quickPrompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={streaming}
              onClick={() => void submitQuestion(prompt)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-1.5 text-left text-xs text-[var(--text-secondary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-50"
            >
              {prompt}
            </button>
          ))}
        </div>
      )}

      {(messages.length > 0 || streamingReply || streaming) && (
        <div className="mt-4 max-h-[28rem] space-y-3 overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)]/60 p-3.5">
          {messages.map((msg) =>
            msg.role === "USER" ? (
              <div key={msg.id} className="flex justify-end">
                <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-[var(--accent-solid)] px-3.5 py-2.5 text-sm leading-relaxed text-white shadow-xs">
                  {msg.contentMarkdown}
                </div>
              </div>
            ) : (
              <div key={msg.id} className="flex justify-start">
                <div className="max-w-[92%] space-y-2 rounded-2xl rounded-bl-sm border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3 text-sm leading-relaxed text-[var(--text-primary)] shadow-xs">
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
              <div className="max-w-[92%] space-y-2 rounded-2xl rounded-bl-sm border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3 text-sm leading-relaxed text-[var(--text-primary)] shadow-xs">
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

          <div ref={listBottomRef} />
        </div>
      )}

      {error && (
        <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </p>
      )}

      <div className="mt-3 flex items-end gap-2">
        <textarea
          rows={2}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void submitQuestion();
            }
          }}
          disabled={streaming}
          placeholder="自由提问，例如：刚才第二题为什么选 A 而不是 B？/ 这个概念在实际中怎么用？"
          className="min-h-[44px] flex-1 resize-none rounded-xl border border-[var(--border-strong)] bg-[var(--bg-page)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] disabled:opacity-60"
        />
        <button
          type="button"
          onClick={() => void submitQuestion()}
          disabled={streaming || !input.trim()}
          className="shrink-0 rounded-xl bg-[var(--accent-solid)] px-4 py-2.5 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-40"
        >
          {streaming ? "回复中..." : "提问"}
        </button>
      </div>
    </section>
  );
}
