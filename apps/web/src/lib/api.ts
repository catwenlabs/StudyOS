import type {
  ActiveSessionSummaryDto,
  AuthAccountDto,
  AuthResponse,
  ClassroomDiscussionMessageDto,
  ClassroomSessionDto,
  CreateClassroomRequest,
  CreateGoalRequest,
  CreateProfileRequest,
  DiagnoseCourseRequest,
  DiagnoseCourseResponse,
  FlashcardDto,
  KnowledgeNodeDto,
  LearnerHabitProfileDto,
  LearnerProfileDto,
  LearningGoalSummaryDto,
  LearningGraphDto,
  LlmSettingsDto,
  LoginRequest,
  RegenerateGoalRequest,
  RegisterRequest,
  RespondClassroomRequest,
  SendDiscussionMessageRequest,
  TeachingBlock,
  TodayReviewNodeDto,
  TopicRecommendationsResponse,
  UpdateHabitProfileRequest,
  UpdateLlmSettingsRequest,
  UpdateProfileRequest,
} from "@studyos/protocol";

const API_BASE =
  (typeof import.meta !== "undefined" && import.meta.env?.VITE_API_URL) ||
  "/api/v1";

const ACCESS_TOKEN_KEY = "studyos_access_token";
const REFRESH_TOKEN_KEY = "studyos_refresh_token";
const ACTIVE_PROFILE_KEY = "studyos_active_profile_id";

export function getAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(ACCESS_TOKEN_KEY);
}

export function saveAuthSession(data: AuthResponse) {
  localStorage.setItem(ACCESS_TOKEN_KEY, data.accessToken);
  localStorage.setItem(REFRESH_TOKEN_KEY, data.refreshToken);
  const defaultProfile =
    data.profiles.find((p) => p.isDefault) ?? data.profiles[0];
  if (defaultProfile && !localStorage.getItem(ACTIVE_PROFILE_KEY)) {
    localStorage.setItem(ACTIVE_PROFILE_KEY, defaultProfile.id);
  }
}

export function clearAuthSession() {
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
  localStorage.removeItem(ACTIVE_PROFILE_KEY);
}

export function getActiveProfileId(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(ACTIVE_PROFILE_KEY);
}

export function setActiveProfileId(profileId: string) {
  localStorage.setItem(ACTIVE_PROFILE_KEY, profileId);
}

function buildHeaders(extra?: HeadersInit, hasJsonBody = false): Headers {
  const token = getAccessToken();
  const activeProfileId = getActiveProfileId();
  const headers = new Headers(extra);
  if (hasJsonBody && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (activeProfileId) {
    headers.set("X-Learner-Profile-Id", activeProfileId);
  }
  return headers;
}

export function getRefreshToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(REFRESH_TOKEN_KEY);
}

let refreshInFlight: Promise<boolean> | null = null;

async function tryRefreshAccessToken(): Promise<boolean> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return false;

  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const res = await fetch(`${API_BASE}/auth/refresh`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refreshToken }),
        });
        if (!res.ok) return false;
        const data = (await res.json()) as {
          accessToken: string;
          refreshToken: string;
        };
        localStorage.setItem(ACCESS_TOKEN_KEY, data.accessToken);
        localStorage.setItem(REFRESH_TOKEN_KEY, data.refreshToken);
        return true;
      } catch {
        return false;
      } finally {
        refreshInFlight = null;
      }
    })();
  }
  return refreshInFlight;
}

function redirectToLogin() {
  clearAuthSession();
  if (
    typeof window !== "undefined" &&
    !window.location.pathname.startsWith("/login") &&
    !window.location.pathname.startsWith("/register")
  ) {
    window.location.replace("/login");
  }
}

const PUBLIC_AUTH_PATHS = new Set([
  "/auth/login",
  "/auth/register",
  "/auth/refresh",
]);

async function request<T>(
  path: string,
  init: RequestInit = {},
  allowRetry = true
): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: buildHeaders(init.headers, Boolean(init.body)),
  });

  if (res.status === 401 && !PUBLIC_AUTH_PATHS.has(path)) {
    if (allowRetry && (await tryRefreshAccessToken())) {
      return request<T>(path, init, false);
    }
    redirectToLogin();
    throw new Error("登录凭证已过期，正在跳转到登录页...");
  }

  if (!res.ok) {
    let message = `请求失败 (${res.status})`;
    try {
      const errBody = (await res.json()) as { message?: string | string[] };
      if (Array.isArray(errBody.message)) {
        message = errBody.message[0] || message;
      } else if (errBody.message) {
        message = errBody.message;
      }
    } catch {
      // ignore json parse error
    }
    throw new Error(message);
  }

  return (await res.json()) as T;
}

export interface ProfileReportResponse {
  profile: LearnerProfileDto;
  habitProfile: {
    preferredStrategiesJson: string[];
    interestAnchorsJson: string[];
    pacePreference: string;
    feedbackStyle: string;
    commonPitfallsJson: string[];
    summaryForUser: string;
  } | null;
  goals: Array<{
    id: string;
    title: string;
    status: string;
    totalNodes: number;
    masteredNodes: number;
    weakNodes: Array<{
      id: string;
      title: string;
      masteryScore: number;
    }>;
  }>;
  recentSessions: Array<{
    id: string;
    goalTitle: string;
    nodeTitle: string;
    status: string;
    dampStage: string;
    summaryMarkdown: string | null;
    startedAt: string;
    completedAt: string | null;
  }>;
}

export interface ClassroomSseHandlers {
  onStageUpdate?: (payload: {
    dampStage: string;
    activeStrategy: string;
    turnCount: number;
    feynmanProbeCount?: number;
    inBacktrack: boolean;
    backtrackTopic: string | null;
    reason: string;
  }) => void;
  onBlock?: (block: TeachingBlock) => void;
  onMasteryPreview?: (payload: {
    nodeId: string;
    masteryScore: number;
    confidence: number;
    status: string;
    feynmanExplanation?: string | null;
  }) => void;
  onSessionCompleted?: (payload: {
    summaryMarkdown: string;
    nextRecommendedNodeId: string | null;
    flashcards?: FlashcardDto[];
  }) => void;
  onError?: (payload: { code: string; message: string }) => void;
  onDone?: (payload: { turnId: string }) => void;
}

async function respondClassroomSse(
  sessionId: string,
  body: RespondClassroomRequest,
  handlers: ClassroomSseHandlers,
  allowRetry = true
): Promise<void> {
  const res = await fetch(`${API_BASE}/classrooms/${sessionId}/respond`, {
    method: "POST",
    headers: buildHeaders({ Accept: "text/event-stream" }, true),
    body: JSON.stringify(body),
  });

  if (res.status === 401) {
    if (allowRetry && (await tryRefreshAccessToken())) {
      return respondClassroomSse(sessionId, body, handlers, false);
    }
    redirectToLogin();
    throw new Error("登录凭证已过期，正在跳转到登录页...");
  }

  if (!res.ok || !res.body) {
    throw new Error(`课堂请求失败 (${res.status})`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const dispatchEvent = (rawEvent: string) => {
    const lines = rawEvent.split(/\r?\n/);
    let eventName = "message";
    const dataLines: string[] = [];
    for (const line of lines) {
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length === 0) return;
    const payload = JSON.parse(dataLines.join("\n"));

    if (eventName === "stage_update") handlers.onStageUpdate?.(payload);
    else if (eventName === "block") handlers.onBlock?.(payload);
    else if (eventName === "mastery_preview") handlers.onMasteryPreview?.(payload);
    else if (eventName === "session_completed") handlers.onSessionCompleted?.(payload);
    else if (eventName === "error") handlers.onError?.(payload);
    else if (eventName === "done") handlers.onDone?.(payload);
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split(/\r?\n\r?\n/);
    buffer = parts.pop() ?? "";
    for (const part of parts) {
      if (part.trim()) dispatchEvent(part);
    }
  }

  if (buffer.trim()) {
    dispatchEvent(buffer);
  }
}

export interface DiscussionSseHandlers {
  onUserMessage?: (message: ClassroomDiscussionMessageDto) => void;
  onDelta?: (delta: string) => void;
  onDone?: (message: ClassroomDiscussionMessageDto) => void;
  onError?: (payload: { code: string; message: string }) => void;
}

async function sendDiscussionMessageSse(
  sessionId: string,
  body: SendDiscussionMessageRequest,
  handlers: DiscussionSseHandlers,
  allowRetry = true
): Promise<void> {
  const res = await fetch(`${API_BASE}/classrooms/${sessionId}/discussion`, {
    method: "POST",
    headers: buildHeaders({ Accept: "text/event-stream" }, true),
    body: JSON.stringify(body),
  });

  if (res.status === 401) {
    if (allowRetry && (await tryRefreshAccessToken())) {
      return sendDiscussionMessageSse(sessionId, body, handlers, false);
    }
    redirectToLogin();
    throw new Error("登录凭证已过期，正在跳转到登录页...");
  }

  if (!res.ok || !res.body) {
    let message = `课后讨论请求失败 (${res.status})`;
    try {
      const errBody = (await res.json()) as { message?: string | string[] };
      if (Array.isArray(errBody.message)) {
        message = errBody.message[0] || message;
      } else if (errBody.message) {
        message = errBody.message;
      }
    } catch {
      // ignore json parse error
    }
    throw new Error(message);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const dispatchEvent = (rawEvent: string) => {
    const lines = rawEvent.split(/\r?\n/);
    let eventName = "message";
    const dataLines: string[] = [];
    for (const line of lines) {
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length === 0) return;
    const payload = JSON.parse(dataLines.join("\n"));

    if (eventName === "user_message") handlers.onUserMessage?.(payload);
    else if (eventName === "delta") handlers.onDelta?.(payload.delta ?? "");
    else if (eventName === "done") handlers.onDone?.(payload);
    else if (eventName === "error") handlers.onError?.(payload);
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split(/\r?\n\r?\n/);
    buffer = parts.pop() ?? "";
    for (const part of parts) {
      if (part.trim()) dispatchEvent(part);
    }
  }

  if (buffer.trim()) {
    dispatchEvent(buffer);
  }
}

export const api = {
  health: () =>
    request<{ status: string; db: string; timestamp: string }>("/health"),
  register: (body: RegisterRequest) =>
    request<AuthResponse>("/auth/register", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  login: (body: LoginRequest) =>
    request<AuthResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  me: () =>
    request<{ account: AuthAccountDto; profiles: LearnerProfileDto[] }>(
      "/auth/me"
    ),
  listProfiles: () => request<LearnerProfileDto[]>("/profiles"),
  createProfile: (body: CreateProfileRequest) =>
    request<LearnerProfileDto>("/profiles", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateProfile: (profileId: string, body: UpdateProfileRequest) =>
    request<LearnerProfileDto>(`/profiles/${profileId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteProfile: (profileId: string) =>
    request<{ deleted: true }>(`/profiles/${profileId}`, {
      method: "DELETE",
    }),
  getProfileReport: (profileId: string) =>
    request<ProfileReportResponse>(`/profiles/${profileId}/report`),

  // Goals & Learning Graph
  listGoals: () => request<LearningGoalSummaryDto[]>("/goals"),
  getTopicRecommendations: () =>
    request<TopicRecommendationsResponse>("/goals/recommendations"),
  diagnoseCourse: (body: DiagnoseCourseRequest) =>
    request<DiagnoseCourseResponse>("/goals/diagnose", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  createGoal: (body: CreateGoalRequest) =>
    request<LearningGraphDto>("/goals", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  getGraph: (goalId: string) =>
    request<LearningGraphDto>(`/goals/${goalId}/graph`),
  regenerateGoal: (goalId: string, body: RegenerateGoalRequest = {}) =>
    request<LearningGraphDto>(`/goals/${goalId}/regenerate`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  deleteGoal: (goalId: string) =>
    request<{ deleted: true }>(`/goals/${goalId}`, {
      method: "DELETE",
    }),
  skipNode: (goalId: string, nodeId: string) =>
    request<KnowledgeNodeDto>(`/goals/${goalId}/nodes/${nodeId}/skip`, {
      method: "POST",
    }),
  expandNode: (goalId: string, nodeId: string) =>
    request<LearningGraphDto>(`/goals/${goalId}/nodes/${nodeId}/expand`, {
      method: "POST",
    }),
  deleteNode: (goalId: string, nodeId: string) =>
    request<LearningGraphDto>(`/goals/${goalId}/nodes/${nodeId}`, {
      method: "DELETE",
    }),

  // Classroom & Reviews
  listActiveSessions: () =>
    request<ActiveSessionSummaryDto[]>("/classrooms/active"),
  createOrResumeClassroom: (body: CreateClassroomRequest) =>
    request<ClassroomSessionDto>("/classrooms", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  getClassroom: (sessionId: string) =>
    request<ClassroomSessionDto>(`/classrooms/${sessionId}`),
  respondClassroomSse,
  getDiscussionMessages: (sessionId: string) =>
    request<ClassroomDiscussionMessageDto[]>(
      `/classrooms/${sessionId}/discussion`
    ),
  sendDiscussionMessageSse,
  clearDiscussionMessages: (sessionId: string) =>
    request<{ cleared: true }>(`/classrooms/${sessionId}/discussion`, {
      method: "DELETE",
    }),
  completeClassroom: (sessionId: string) =>
    request<{
      sessionId: string;
      summaryMarkdown: string;
      masteryScore: number;
      status: string;
      nextRecommendedNodeId: string | null;
      flashcards?: FlashcardDto[];
    }>(`/classrooms/${sessionId}/complete`, { method: "POST" }),

  // Habits & Reviews
  getHabits: () => request<LearnerHabitProfileDto>("/habits"),
  updateHabits: (body: UpdateHabitProfileRequest) =>
    request<LearnerHabitProfileDto>("/habits", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  getTodayReviews: () => request<TodayReviewNodeDto[]>("/reviews/today"),

  // LLM Settings
  getLlmSettings: () => request<LlmSettingsDto>("/settings/llm"),
  updateLlmSettings: (body: UpdateLlmSettingsRequest) =>
    request<LlmSettingsDto>("/settings/llm", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  testLlmConnection: (overrides?: {
    llmBaseUrl?: string;
    llmApiKey?: string;
    fastModel?: string;
  }) =>
    request<{ ok: boolean; model: string; latencyMs: number; message: string }>(
      "/settings/llm/test",
      {
        method: "POST",
        body: JSON.stringify(overrides ?? {}),
      }
    ),
};
