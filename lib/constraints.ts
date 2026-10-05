/**
 * lib/constraints.ts — Hard constraints and eligibility
 *
 * Two separate questions, deliberately kept apart:
 *
 *   fit         — how well does this role suit the candidate (the AI's job)
 *   eligibility — can the candidate actually take it (deterministic, here)
 *
 * A posting can score 5/5 on fit and still be untakeable: it pays ₹4L against a
 * ₹12L floor, or requires US work authorization the candidate does not have.
 * Collapsing both into one score hides exactly the jobs that waste the
 * candidate's time, so eligibility reports its own per-dimension states and
 * caps the score rather than being folded into it.
 *
 * Every dimension is three-state — `pass` / `unknown` / `fail`.
 *
 * `unknown` is not a softer `fail`. Most sources (RemoteOK, Remotive, the
 * aggregator APIs) publish no salary band and no authorization requirement, so
 * absence is the common case for a fresher targeting India/Remote roles.
 * Treating it as `fail` empties the digest of precisely the postings the
 * candidate is eligible for. `fail` is reserved for a posting that actively
 * contradicts the constraint.
 */

import type {
    Constraints,
    EligibilityCheck,
    EligibilityDimension,
    EligibilityReport,
    Job,
    JobEvaluation,
} from "./types";
import { worstEligibilityState } from "./types";
import { isSeniorRole } from "./seniority";
import { loadActiveProfile } from "./config";
import {
    MAX_UNKNOWN_ELIGIBILITY_PENALTY,
    SCORE_SENIOR_EXCLUDED,
    UNKNOWN_ELIGIBILITY_PENALTY,
} from "./constants";

// ─── Loading ───────────────────────────────────────────────────

/** Whether the profile declares any constraint worth enforcing. */
export function hasConstraints(c?: Constraints): boolean {
    if (!c) return false;
    return Boolean(
        c.salary_min ||
            c.dealbreakers?.length ||
            c.must_have?.length ||
            c.max_experience_years ||
            (c.markets && Object.keys(c.markets).length > 0),
    );
}

export function loadConstraints(): Constraints {
    return loadActiveProfile().data.constraints || {};
}

// ─── Salary ────────────────────────────────────────────────────

/**
 * Indian and international salary notations, longest-first so `lakh` is not
 * consumed by a `l` prefix and `per month` is not read as `per`.
 */
const SALARY_PATTERNS: readonly { re: RegExp; multiplier?: number }[] = [
    // ₹12L / Rs 12 lakh / 12 LPA. The bare `L` suffix is the most common
    // Indian form and has to be matched here, ahead of the plain-rupee pattern
    // below — otherwise "₹12L" falls through and reads as a salary of ₹12.
    {
        re: /(?:₹|rs\.?|inr)\s*(\d+(?:\.\d+)?)\s*(lpa|lakhs?|lacs?|crores?|cr|l)\b/i,
        multiplier: 1,
    },
    // ₹800000 / ₹8,00,000
    { re: /(?:₹|rs\.?|inr)\s*(\d[\d,]{2,})\s*(?:\/|per\s*)?(?:a|an|yr|year)?\b/i },
    // $120k
    { re: /\$\s*(\d+(?:\.\d+)?)\s*(k\b|per\s*year|\/year)/i, multiplier: 1000 },
    // $120,000
    { re: /\$\s*(\d[\d,]{3,})/ },
    // 12LPA without a symbol
    { re: /\b(\d+(?:\.\d+)?)\s*(lpa|lakhs?|lacs?)\b/i },
    // bare "per annum: 400,000"
    {
        re: /(?:per\s*annum|pa\b|p\.?a\.?|annual salary|ctc)\D{0,12}(\d[\d,]{3,})/i,
    },
];

/** Annualize Indian notation, where the multiplier depends on the suffix. */
const INDIAN_SUFFIX: Record<string, number> = {
    lakh: 100_000,
    lakhs: 100_000,
    lac: 100_000,
    lacs: 100_000,
    lpa: 100_000,
    cr: 10_000_000,
    crore: 10_000_000,
    crores: 10_000_000,
    l: 100_000,
};

/** Monthly figures scaled to annual. */
const MONTHLY_MARKERS = /\b(per\s*month|per\s*month\/year|p\.?m\.?|\/\s*month|monthly)\b/i;

function normalizeNumber(raw: string): number {
    return Number(raw.replace(/,/g, ""));
}

/**
 * Best-effort annual salary from posting text.
 *
 * Returns `null` when the posting states no figure — which is the common case,
 * and must be reported as `unknown` rather than a floor violation.
 */
export function parseSalary(text: string): number | null {
    for (const { re, multiplier } of SALARY_PATTERNS) {
        const m = text.match(re);
        if (!m || m[1] === undefined) continue;

        let value = normalizeNumber(m[1]);
        if (!Number.isFinite(value) || value <= 0) continue;

        if (multiplier !== undefined) value *= multiplier;

        const suffix = m[2]?.toLowerCase();
        if (suffix && INDIAN_SUFFIX[suffix]) {
            value *= INDIAN_SUFFIX[suffix];
            return value;
        }

        // "₹80,000 per month" must not be compared against an annual floor as
        // if it were the whole year.
        const window = text.slice(Math.max(0, m.index ?? 0), (m.index ?? 0) + m[0].length + 24);
        if (MONTHLY_MARKERS.test(window)) value *= 12;

        return value;
    }
    return null;
}

// ─── Work authorization ────────────────────────────────────────

/**
 * Explicit authorization language. Deliberately narrow: a model asked whether
 * the candidate may work somewhere will happily invent a pass or a fail from a
 * posting that never mentions it, so only unambiguous statements count.
 */
const AUTH_FAIL = /\b(?:must\s+(?:be\s+)?(?:authorized|authorised|eligible)\s+to\s+work|require[sd]?\s+(?:a\s+)?work\s+(?:visa|permit|authorization|authorisation)|citizen(?:ship)?\s+required|security\s+clearance\s+required)\b/i;

const AUTH_PASS = /\b(?:no\s+(?:work\s+)?(?:visa|permit)\s+(?:is\s+)?required|visa\s+sponsorship\s+(?:is\s+)?available|work\s+authorization\s+provided)\b/i;

/**
 * Whether the posting addresses work authorization, and how.
 *
 * Returns `unknown` for the overwhelmingly common case of a posting that says
 * nothing about it, which is exactly right: silence is not a gate.
 */
export function checkWorkAuth(
    text: string,
    markets: Constraints["markets"],
): { state: "pass" | "unknown" | "fail"; detail: string } {
    const explicitFail = AUTH_FAIL.test(text);
    const explicitPass = AUTH_PASS.test(text);

    // A named market the candidate is not authorized for is a real blocker,
    // even when the posting never states an authorization requirement.
    if (markets && !explicitPass) {
        for (const [market, cfg] of Object.entries(markets)) {
            if (cfg?.authorized === false && new RegExp(`\\b${market}\\b`, "i").test(text)) {
                return {
                    state: "fail",
                    detail: `Requires ${market} work authorization`,
                };
            }
        }
    }

    if (explicitFail) {
        return { state: "fail", detail: "Posting requires existing work authorization" };
    }
    if (explicitPass) {
        return { state: "pass", detail: "Posting states no authorization required" };
    }
    return { state: "unknown", detail: "Posting does not mention authorization" };
}

// ─── Dealbreakers ──────────────────────────────────────────────

/**
 * First dealbreaker matched by the posting, or null.
 *
 * Whole-string containment, not regex: a dealbreaker like `5+ years` is a
 * literal the candidate typed, and treating it as a pattern would turn the `+`
 * into a quantifier and match "15 years" or "5 years" unpredictably.
 */
export function findDealbreaker(
    job: Pick<Job, "title" | "snippet" | "description">,
    dealbreakers: string[] | undefined,
): string | null {
    if (!dealbreakers?.length) return null;
    const hay = `${job.title} ${job.snippet || ""} ${job.description || ""}`.toLowerCase();
    for (const raw of dealbreakers) {
        const needle = String(raw).trim().toLowerCase();
        if (needle && hay.includes(needle)) return raw;
    }
    return null;
}

// ─── Eligibility ───────────────────────────────────────────────

/**
 * Everything a posting says about itself.
 *
 * `location` is included because market authorization is a property of where
 * the role sits, not of the JD body — a posting in "Austin, United States"
 * says nothing about authorization precisely because it does not need to.
 */
function postingText(job: Job): string {
    return `${job.title} ${job.location || ""} ${job.snippet || ""} ${job.description || ""}`;
}

/**
 * Evaluate whether the candidate can take this role, per dimension.
 *
 * Every declared constraint gets a check, so a posting that is silent on all of
 * them yields an all-`unknown` report and only the small unknown penalty — not
 * a disqualification.
 */
export function assessEligibility(
    job: Job,
    constraints: Constraints = loadConstraints(),
): EligibilityReport {
    const checks: EligibilityCheck[] = [];
    const text = postingText(job);

    if (constraints.salary_min && constraints.salary_min > 0) {
        const stated = parseSalary(text);
        if (stated === null) {
            checks.push({
                dimension: "salary",
                state: "unknown",
                detail: "Salary not disclosed",
            });
        } else if (stated < constraints.salary_min) {
            checks.push({
                dimension: "salary",
                state: "fail",
                detail: `States ~${Math.round(stated / 100000) / 10}L ${constraints.salary_currency || ""}, below floor`,
            });
        } else {
            checks.push({
                dimension: "salary",
                state: "pass",
                detail: `At or above floor of ${constraints.salary_currency || ""}${constraints.salary_min}`,
            });
        }
    }

    if (constraints.max_experience_years) {
        // Reuses the shared seniority rule so experience gating cannot drift
        // from title gating — two copies of "is this too senior" is how they
        // came to disagree in the first place.
        if (isSeniorRole(job.title, job.snippet)) {
            checks.push({
                dimension: "experience",
                state: "fail",
                detail: `Role is senior-level; profile targets ≤${constraints.max_experience_years} years`,
            });
        }
        // Deliberately no `unknown` case. A posting that states no experience
        // requirement is not an unresolved risk — it is the normal shape of a
        // junior ad — so charging a penalty or printing a flag for it would
        // penalise the candidate for the posting's good behaviour.
    }

    if (constraints.markets && Object.keys(constraints.markets).length > 0) {
        const auth = checkWorkAuth(text, constraints.markets);
        checks.push({
            dimension: "workAuth",
            state: auth.state,
            detail: auth.detail,
        });
    }

    return {
        checks,
        failed: checks.filter((c) => c.state === "fail").map((c) => c.dimension),
        unknown: checks.filter((c) => c.state === "unknown").map((c) => c.dimension),
    };
}

/**
 * Apply constraints to one evaluation in place.
 *
 * Mirrors the `seniorMismatch` contract in `rank.ts`: preserve the model's
 * score on `rawOverall`, cap the score, keep the verdict consistent, and stay
 * idempotent so re-running rank never compounds.
 */
export function applyConstraints(
    job: Job,
    constraints: Constraints = loadConstraints(),
): JobEvaluation | undefined {
    const ev = job.evaluation;
    if (!ev) return undefined;

    // Record the model's score once, before any deterministic rule touches it.
    // Every adjustment below is derived from this value rather than from the
    // current `overall`, which is what makes re-running rank free and safe: the
    // result is a pure function of (rawOverall, posting, constraints).
    if (ev.rawOverall === undefined) ev.rawOverall = ev.overall;

    const addFlag = (flag: string): void => {
        if (!ev.redFlags.includes(flag)) ev.redFlags.push(flag);
    };

    // Restart from the model's score so a second pass cannot compound the first.
    ev.overall = ev.rawOverall;
    ev.dealbreaker = undefined;
    ev.eligibility = undefined;

    // Seniority is an eligibility concern that `rank.ts` may already have
    // applied. Re-asserting the cap keeps the two rules order-independent.
    if (ev.seniorMismatch) {
        ev.overall = Math.min(ev.overall, SCORE_SENIOR_EXCLUDED);
    }

    if (!hasConstraints(constraints)) {
        if (ev.seniorMismatch) {
            ev.verdict = scoreVerdict(ev.overall);
            ev.recommendation = "Skip — senior-level role";
        }
        return ev;
    }

    const dealbreaker = findDealbreaker(job, constraints.dealbreakers);
    if (dealbreaker) {
        ev.dealbreaker = dealbreaker;
        addFlag(`Matches dealbreaker: ${dealbreaker}`);
        ev.overall = Math.min(ev.overall, SCORE_SENIOR_EXCLUDED);
        ev.verdict = scoreVerdict(ev.overall);
        ev.recommendation = `Skip — matches dealbreaker "${dealbreaker}"`;
        return ev;
    }

    const report = assessEligibility(job, constraints);
    if (report.checks.length === 0) return ev;

    ev.eligibility = report;

    if (report.failed.length > 0) {
        for (const c of report.checks.filter((x) => x.state === "fail")) {
            addFlag(`Ineligible: ${c.dimension} — ${c.detail}`);
        }
        ev.overall = Math.min(ev.overall, SCORE_SENIOR_EXCLUDED);
        ev.verdict = scoreVerdict(ev.overall);
        ev.recommendation = `Skip — ineligible (${report.failed.join(", ")})`;
        return ev;
    }

    if (report.unknown.length > 0) {
        const perDimension =
            constraints.unknown_penalty ?? UNKNOWN_ELIGIBILITY_PENALTY;
        const ceiling =
            constraints.unknown_penalty ??
            MAX_UNKNOWN_ELIGIBILITY_PENALTY;
        const penalty = Math.min(
            ceiling,
            perDimension * report.unknown.length,
        );
        ev.overall = Math.max(1, ev.overall - penalty);
        ev.verdict = scoreVerdict(ev.overall);
        // No red flag for `unknown`. These are not concerns with the posting —
        // they are gaps in what the posting chose to disclose, and the
        // eligibility line already says so. Copying them into redFlags made
        // every unreported-salary job read as though something were wrong.
    }

    return ev;
}

function scoreVerdict(score: number): JobEvaluation["verdict"] {
    if (score >= 4.0) return "strong";
    if (score >= 3.5) return "review";
    if (score >= 3.0) return "maybe";
    return "skip";
}

/** Whether this job must never reach the digest, whatever the score. */
export function isIneligible(ev?: JobEvaluation): boolean {
    if (!ev) return false;
    return Boolean(ev.seniorMismatch || ev.dealbreaker || ev.eligibility?.failed.length);
}

/** Aggregate eligibility state, for display. */
export function eligibilityState(
    ev?: JobEvaluation,
): "pass" | "unknown" | "fail" | undefined {
    if (!ev?.eligibility) return undefined;
    return worstEligibilityState(ev.eligibility);
}