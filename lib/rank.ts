/**
 * lib/rank.ts — Job ranking and filtering
 *
 * Filters jobs by score threshold and sorts by overall fit.
 */

import type { Constraints, Job, RankOptions, RankResult } from "./types";
import { scoreToVerdict } from "./types";
import { SCORE_STRONG, SCORE_REVIEW, SCORE_SENIOR_EXCLUDED } from "./constants";
import { isSeniorRole } from "./seniority";
import { applyConstraints, isIneligible, loadConstraints } from "./constraints";

// ─── Exclude senior roles ─────────────────────────────────────

const SENIOR_EXCLUSION_FLAG = "Senior-level role — outside target profile";
const SENIOR_ADVICE_FLAG =
    "Senior/Staff/Principal title; not an entry-level or early-career role";

/**
 * Exclude senior-level postings from the candidate set.
 *
 * The profile targets entry-level, junior and early-career roles, so a senior
 * posting is out of scope rather than merely a weak match. Scoring is forced
 * below any plausible inclusion threshold and the job is tagged
 * `seniorMismatch`, which `filterForDigest` also enforces — so exclusion does
 * not depend on the configured `score_threshold` staying where it is today.
 *
 * The pre-exclusion score is retained on `rawOverall` so the decision can be
 * re-applied for free, and re-running rank is idempotent.
 */
function excludeSeniorRoles(jobs: Job[]): void {
    for (const job of jobs) {
        const ev = job.evaluation;
        if (!ev) continue;

        // Record the model's score once. Re-running rank must not compound.
        if (ev.rawOverall === undefined) ev.rawOverall = ev.overall;

        // Already excluded — do not append the flags twice.
        if (ev.seniorMismatch) continue;

        if (!isSeniorRole(job.title, job.snippet)) continue;

        ev.seniorMismatch = true;
        ev.overall = Math.min(ev.overall, SCORE_SENIOR_EXCLUDED);
        // Keep the verdict consistent with the score it now reports.
        ev.verdict = scoreToVerdict(ev.overall);
        ev.recommendation = "Skip — senior-level role";
        for (const flag of [SENIOR_EXCLUSION_FLAG, SENIOR_ADVICE_FLAG]) {
            if (!ev.redFlags.includes(flag)) ev.redFlags.push(flag);
        }
    }
}

/**
 * Apply declared dealbreakers and eligibility checks.
 *
 * Runs after senior exclusion because seniority is itself an eligibility
 * concern; `isIneligible` treats the two the same way at the digest boundary,
 * so the reader sees one rule rather than two that happen to agree.
 *
 * Safe to re-run: `applyConstraints` preserves the model's score on
 * `rawOverall`, so tuning a constraint and re-ranking costs no inference.
 */
function applyDeclaredConstraints(
    jobs: Job[],
    constraints: Constraints,
): void {
    for (const job of jobs) {
        applyConstraints(job, constraints);
    }
}

// ─── Main ranking function ────────────────────────────────────

export function rankJobs(
    jobs: Job[],
    options: RankOptions & { constraints?: Constraints } = {},
): RankResult {
    const { minScore = SCORE_REVIEW, maxJobs = 50 } = options;
    const constraints = options.constraints;

    excludeSeniorRoles(jobs);

    // Constraints are opt-in rather than read from the profile here. Rank is
    // the only place scores are finalized, so defaulting to the active profile
    // would make `rankJobs` depend on config state — the same call would
    // return different scores depending on which profile is active, and no
    // caller could predict that. `digest` loads and passes them explicitly.
    if (constraints) applyDeclaredConstraints(jobs, constraints);

    const result: RankResult = {
        strongMatches: [],
        worthReviewing: [],
        belowThreshold: [],
        unscored: [],
    };

    for (const job of jobs) {
        if (!job.evaluation?.overall) {
            result.unscored.push(job);
        } else if (job.evaluation.overall >= SCORE_STRONG) {
            result.strongMatches.push(job);
        } else if (job.evaluation.overall >= minScore) {
            result.worthReviewing.push(job);
        } else {
            result.belowThreshold.push(job);
        }
    }

    const sortByScore = (a: Job, b: Job) =>
        (b.evaluation?.overall || 0) - (a.evaluation?.overall || 0);

    result.strongMatches.sort(sortByScore);
    result.worthReviewing.sort(sortByScore);
    result.belowThreshold.sort(sortByScore);

    result.unscored.sort((a, b) =>
        String(b.postedAt || "").localeCompare(String(a.postedAt || "")),
    );

    console.log(
        `Ranked: ${result.strongMatches.length} strong, ${result.worthReviewing.length} review, ${result.belowThreshold.length} below, ${result.unscored.length} unscored`,
    );

    return result;
}

// ─── Filter for digest ────────────────────────────────────────

/**
 * Select the jobs that reach the email.
 *
 * Ineligible postings — senior-level, matching a declared dealbreaker, or
 * failing an eligibility dimension — are dropped here as well, so exclusion
 * holds even if `score_threshold` is configured low enough for a forced score
 * to pass. This is the same belt-and-braces guarantee the senior exclusion
 * already relied on, widened to every hard constraint.
 */
export function filterForDigest(
    ranked: RankResult,
    maxJobs: number = 10,
): Job[] {
    const scored = [...ranked.strongMatches, ...ranked.worthReviewing];
    return scored.filter((j) => !isIneligible(j.evaluation)).slice(0, maxJobs);
}
