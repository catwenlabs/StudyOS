import type { FeedbackStyle, PacePreference } from "@studyos/database";

export interface HabitState {
  preferredStrategies: string[];
  interestAnchors: string[];
  pacePreference: PacePreference;
  feedbackStyle: FeedbackStyle;
  commonPitfalls: string[];
  summaryForUser: string;
}

export interface HabitOverrides {
  preferredStrategies?: string[];
  interestAnchors?: string[];
  pacePreference?: PacePreference;
  feedbackStyle?: FeedbackStyle;
}

export interface DistilledHabitPatch {
  effectiveStrategies?: string[];
  discoveredInterests?: string[];
  pacePreference?: PacePreference;
  feedbackStyle?: FeedbackStyle;
  pitfalls?: string[];
  summaryForUser?: string;
}

function dedupeCap(items: string[], max: number, maxLength?: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const trimmed = raw.trim();
    const val = maxLength ? trimmed.slice(0, maxLength).trim() : trimmed;
    if (!val || seen.has(val)) continue;
    seen.add(val);
    out.push(val);
    if (out.length >= max) break;
  }
  return out;
}

export function mergeDistilledHabit(
  current: HabitState,
  patch: DistilledHabitPatch,
  overrides: HabitOverrides
): HabitState {
  const preferredStrategies = overrides.preferredStrategies
    ? dedupeCap(overrides.preferredStrategies, 5)
    : dedupeCap(
        [...(patch.effectiveStrategies ?? []), ...current.preferredStrategies],
        5
      );

  const interestAnchors = overrides.interestAnchors
    ? dedupeCap(overrides.interestAnchors, 8, 24)
    : dedupeCap(
        [...(patch.discoveredInterests ?? []), ...current.interestAnchors],
        8,
        24
      );

  const pacePreference =
    overrides.pacePreference ?? patch.pacePreference ?? current.pacePreference;

  const feedbackStyle =
    overrides.feedbackStyle ?? patch.feedbackStyle ?? current.feedbackStyle;

  const commonPitfalls = dedupeCap(
    [...(patch.pitfalls ?? []), ...current.commonPitfalls],
    6
  );

  const summaryForUser =
    patch.summaryForUser?.trim() || current.summaryForUser;

  return {
    preferredStrategies,
    interestAnchors,
    pacePreference,
    feedbackStyle,
    commonPitfalls,
    summaryForUser,
  };
}
