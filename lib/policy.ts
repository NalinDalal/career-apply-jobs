/**
 * lib/policy.ts — Named product policies.
 *
 * Values live in `lib/constants.ts`; this module documents the *why* so a
 * threshold is never tuned silently. Changing a number here requires
 * updating its test (see CONTRIBUTING.md).
 */

import {
    SCORE_STRONG,
    SCORE_REVIEW,
    HEURISTIC_MAX_SCORE,
    AI_EVAL_BUDGET,
} from "./constants";

export const POLICY = {
    /** Scores ≥ 4.0 earn the strong-match section. High precision by design:
     * the product promise is relevance, not volume. */
    strongMatchThreshold: SCORE_STRONG,
    /** Scores ≥ 3.5 are worth reviewing. Below 3.5 is a weak match. */
    reviewThreshold: SCORE_REVIEW,
    /** Max jobs that reach the email. An inbox with 30 jobs is a search
     * page, not a briefing. Enforced by `filterForDigest`. */
    maxDigestJobs: 10,
    /** AI requests per digest run. Remainder fall back to keyword scoring. */
    aiEvaluationBudget: AI_EVAL_BUDGET,
    /** Heuristic ceiling. Keyword overlap is a prescreen for allocating the
     * AI budget, never a verdict — it must never reach strong. */
    heuristicCeiling: HEURISTIC_MAX_SCORE,
} as const;

export function assertPolicyInvariants(): void {
    if (!(POLICY.heuristicCeiling < POLICY.strongMatchThreshold)) {
        throw new Error(
            `heuristic ceiling (${POLICY.heuristicCeiling}) must stay below strong threshold (${POLICY.strongMatchThreshold})`,
        );
    }
    if (!(POLICY.reviewThreshold < POLICY.strongMatchThreshold)) {
        throw new Error("review threshold must stay below strong threshold");
    }
}
