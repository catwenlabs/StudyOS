import { QueryClient, queryOptions } from "@tanstack/react-query";
import { api } from "./api";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 10 * 60_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

export const queryKeys = {
  me: ["me"] as const,
  profiles: ["profiles"] as const,
  goals: ["goals"] as const,
  topicRecommendations: (profileId: string) =>
    ["topicRecommendations", profileId] as const,
  activeSessions: ["activeSessions"] as const,
  todayReviews: ["todayReviews"] as const,
  graph: (goalId: string) => ["graph", goalId] as const,
  classroom: (sessionId: string) => ["classroom", sessionId] as const,
  habits: ["habits"] as const,
  llmSettings: ["llmSettings"] as const,
  profileReport: (profileId: string) => ["profileReport", profileId] as const,
};

export const meQueryOptions = () =>
  queryOptions({
    queryKey: queryKeys.me,
    queryFn: () => api.me(),
    staleTime: 60_000,
  });

export const profilesQueryOptions = () =>
  queryOptions({
    queryKey: queryKeys.profiles,
    queryFn: () => api.listProfiles(),
    staleTime: 60_000,
  });

export const goalsQueryOptions = () =>
  queryOptions({
    queryKey: queryKeys.goals,
    queryFn: () => api.listGoals(),
  });

export const topicRecommendationsQueryOptions = (profileId: string) =>
  queryOptions({
    queryKey: queryKeys.topicRecommendations(profileId),
    queryFn: () => api.getTopicRecommendations(),
    staleTime: 10 * 60_000,
    retry: 0,
  });

export const activeSessionsQueryOptions = () =>
  queryOptions({
    queryKey: queryKeys.activeSessions,
    queryFn: () => api.listActiveSessions(),
  });

export const todayReviewsQueryOptions = () =>
  queryOptions({
    queryKey: queryKeys.todayReviews,
    queryFn: () => api.getTodayReviews(),
  });

export const graphQueryOptions = (goalId: string) =>
  queryOptions({
    queryKey: queryKeys.graph(goalId),
    queryFn: () => api.getGraph(goalId),
  });

export const classroomQueryOptions = (sessionId: string) =>
  queryOptions({
    queryKey: queryKeys.classroom(sessionId),
    queryFn: () => api.getClassroom(sessionId),
    staleTime: 15_000,
  });

export const habitsQueryOptions = () =>
  queryOptions({
    queryKey: queryKeys.habits,
    queryFn: () => api.getHabits(),
  });

export const llmSettingsQueryOptions = () =>
  queryOptions({
    queryKey: queryKeys.llmSettings,
    queryFn: () => api.getLlmSettings(),
  });

export const profileReportQueryOptions = (profileId: string) =>
  queryOptions({
    queryKey: queryKeys.profileReport(profileId),
    queryFn: () => api.getProfileReport(profileId),
  });
