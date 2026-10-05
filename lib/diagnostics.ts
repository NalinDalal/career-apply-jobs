/**
 * lib/diagnostics.ts — Structured run observability.
 *
 * One question this answers: when the email contains zero jobs, did scanning
 * fail, did dedup remove everything, did ranking reject everything, did the
 * AI fail, or did email fail? Each run produces a RunDiagnostics record so
 * that is answerable without re-running the pipeline.
 */

import type { Job, RunDiagnostics, ScanSourceResult } from "./types";
import { createJobId } from "./types";
import { todayKey } from "./constants";

export function buildRunDiagnostics(args: {
    runId?: string;
    /** Post-dedup unique jobs (i.e. `allJobs` after `deduplicateJobs`). */
    scannedJobs: Job[];
    duplicates: number;
    freshCount: number;
    aiEvaluated: number;
    digestJobs: Job[];
    emailSent: boolean;
    jobsMarkedSeen: number;
    sourceResults?: ScanSourceResult[];
}): RunDiagnostics {
    const strong = args.digestJobs.filter(
        (j) => (j.evaluation?.overall ?? 0) >= 4.0,
    ).length;
    const review = args.digestJobs.length - strong;
    // Jobs surviving deterministic exclusion (senior / dealbreaker / fail).
    // Recomputed here rather than threaded through so diagnostics never
    // depend on rank internals.
    const eligible = args.scannedJobs.filter(
        (j) =>
            !j.evaluation?.seniorMismatch &&
            !j.evaluation?.dealbreaker &&
            !(j.evaluation?.eligibility?.failed.length ?? 0),
    ).length;

    return {
        runId: args.runId ?? todayKey(),
        scanned: args.scannedJobs.length + args.duplicates,
        duplicates: args.duplicates,
        alreadySeen: Math.max(0, args.scannedJobs.length - args.freshCount),
        eligible,
        aiEvaluated: args.aiEvaluated,
        strong,
        review,
        emailSent: args.emailSent,
        jobsMarkedSeen: args.jobsMarkedSeen,
        perSource: (args.sourceResults ?? []).map((r) =>
            r.ok
                ? { source: r.source, jobs: r.jobs.length }
                : { source: r.source, jobs: 0, error: r.error },
        ),
    };
}

/** Stable dedup key used by diagnostics and the seen-store alike. */
export function jobKey(job: Job): string {
    return job.id || createJobId(job);
}
