import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Outlet,
  redirect,
} from "@tanstack/react-router";
import type { QueryClient } from "@tanstack/react-query";
import { getAccessToken } from "@/lib/api";
import {
  activeSessionsQueryOptions,
  classroomQueryOptions,
  goalsQueryOptions,
  graphQueryOptions,
  habitsQueryOptions,
  llmSettingsQueryOptions,
  meQueryOptions,
  profileReportQueryOptions,
  profilesQueryOptions,
  todayReviewsQueryOptions,
} from "@/lib/queryClient";
import { AppShell } from "@/components/layout/AppShell";
import { HomePage } from "@/pages/HomePage";

export interface RouterContext {
  queryClient: QueryClient;
}

function requireAuth() {
  if (!getAccessToken()) {
    throw redirect({ to: "/login", replace: true });
  }
}

const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: () => (
    <AppShell>
      <Outlet />
    </AppShell>
  ),
});

const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  beforeLoad: requireAuth,
  loader: ({ context: { queryClient } }) => {
    // Non-blocking prefetch so route switch is 0ms while warming cache on intent hover
    void queryClient.prefetchQuery(meQueryOptions());
    void queryClient.prefetchQuery(goalsQueryOptions());
    void queryClient.prefetchQuery(activeSessionsQueryOptions());
    void queryClient.prefetchQuery(todayReviewsQueryOptions());
  },
  component: HomePage,
});

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  component: lazyRouteComponent(() => import("@/pages/LoginPage"), "LoginPage"),
});

const registerRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/register",
  component: lazyRouteComponent(
    () => import("@/pages/RegisterPage"),
    "RegisterPage"
  ),
});

const profilesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/profiles",
  beforeLoad: requireAuth,
  loader: ({ context: { queryClient } }) => {
    void queryClient.prefetchQuery(profilesQueryOptions());
  },
  component: lazyRouteComponent(
    () => import("@/pages/ProfilesPage"),
    "ProfilesPage"
  ),
});

const goalRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/goals/$goalId",
  beforeLoad: requireAuth,
  loader: ({ context: { queryClient }, params }) => {
    void queryClient.prefetchQuery(graphQueryOptions(params.goalId));
  },
  component: lazyRouteComponent(
    () => import("@/pages/GoalCoursePage"),
    "GoalCoursePage"
  ),
});

const classroomRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/classroom/$sessionId",
  beforeLoad: requireAuth,
  loader: ({ context: { queryClient }, params }) => {
    void queryClient.prefetchQuery(classroomQueryOptions(params.sessionId));
  },
  component: lazyRouteComponent(
    () => import("@/pages/ClassroomPage"),
    "ClassroomPage"
  ),
});

const habitsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/habits",
  beforeLoad: requireAuth,
  loader: ({ context: { queryClient } }) => {
    void queryClient.prefetchQuery(habitsQueryOptions());
  },
  component: lazyRouteComponent(
    () => import("@/pages/HabitsPage"),
    "HabitsPage"
  ),
});

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/settings",
  beforeLoad: requireAuth,
  loader: ({ context: { queryClient } }) => {
    void queryClient.prefetchQuery(llmSettingsQueryOptions());
  },
  component: lazyRouteComponent(
    () => import("@/pages/SettingsPage"),
    "SettingsPage"
  ),
});

const reportRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/reports/$profileId",
  beforeLoad: requireAuth,
  loader: ({ context: { queryClient }, params }) => {
    void queryClient.prefetchQuery(profileReportQueryOptions(params.profileId));
  },
  component: lazyRouteComponent(
    () => import("@/pages/ProfileReportPage"),
    "ProfileReportPage"
  ),
});

const routeTree = rootRoute.addChildren([
  homeRoute,
  loginRoute,
  registerRoute,
  profilesRoute,
  goalRoute,
  classroomRoute,
  habitsRoute,
  settingsRoute,
  reportRoute,
]);

export function createAppRouter(queryClient: QueryClient) {
  return createRouter({
    routeTree,
    context: { queryClient },
    defaultPreload: "intent",
    defaultPreloadStaleTime: 15_000,
    scrollRestoration: true,
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
