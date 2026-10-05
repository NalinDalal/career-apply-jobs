/**
 * lib/scoreHistory.ts — Persistent score history per job
 *
 * Maintains data/scores.json with per-job score snapshots so profile changes
 * can be compared over time. Each entry records:
 *   - jobId        canonical identifier
 *   - timestamp
 *   - profileVersion  hash of the profile config at the time of scoring
 *   - overall, rawOverall, verdict, eligibility state
 *   - source: "ai" | "heuristic"
 */

import { readFileSync, writeFileSync, existsSync } from "fs";
import { resolve } from "path";
import type { Job, JobEvaluation, Constraints } from "./types";
import { createJobId } from "./types";
import { loadActiveProfile, ROOT } from "./config";

const SCORES_PATH = resolve(ROOT, "data/scores.json");

export interface ScoreSnapshot {
    timestamp: string;
    profileVersion: string;
    overall: number;
    rawOverall?: number;
    verdict: string;
    eligibility?: {
        state: "pass" | "unknown" | "fail";
        failed: string[];
        unknown: string[];
    };
    source: "ai" | "heuristic";
    redFlags: string[];
}

export interface ScoreHistoryEntry {
    jobId: string;
    company: string;
    title: string;
    url: string;
    scores: ScoreSnapshot[];
}

interface ScoreStore {
    version: string;
    updated: string;
    entries: Record<string, ScoreHistoryEntry>;
}

function loadStore(): ScoreStore {
    try {
        if (existsSync(SCORES_PATH)) {
            const raw = readFileSync(SCORES_PATH, "utf-8");
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed.entries === "object") {
                return {
                    version: parsed.version || "1",
                    updated: parsed.updated || new Date().toISOString(),
                    entries: parsed.entries,
                };
            }
        }
    } catch {
        // start fresh
    }
    return { version: "1", updated: new Date().toISOString(), entries: {} };
}

function saveStore(store: ScoreStore): void {
    store.updated = new Date().toISOString();
    writeFileSync(SCORES_PATH, JSON.stringify(store, null, 2));
}

function profileVersion(): string {
    try {
        const profile = loadActiveProfile();
        const data = profile.data;
        const parts = [
            JSON.stringify(data.target_roles || []),
            JSON.stringify(data.target_locations || []),
            JSON.stringify(data.skills || {}),
            JSON.stringify(data.experience || {}),
            JSON.stringify(data.constraints || {}),
            JSON.stringify(data.preferences || {}),
        ];
        let hash = 0;
        for (const p of parts) {
            for (let i = 0; i < p.length; i++) {
                hash = (hash << 5) - hash + p.charCodeAt(i);
                hash |= 0;
            }
        }
        return Math.abs(hash).toString(16);
    } catch {
        return "unknown";
    }
}

/**
 * Record a score snapshot for a job.
 */
export function recordScore(
    job: Job,
    evaluation: JobEvaluation,
    source: "ai" | "heuristic" = "heuristic",
): void {
    const store = loadStore();
    const id = createJobId(job);
    const entry = store.entries[id] || {
        jobId: id,
        company: job.company,
        title: job.title,
        url: job.url,
        scores: [],
    };

    entry.scores.push({
        timestamp: new Date().toISOString(),
        profileVersion: profileVersion(),
        overall: evaluation.overall,
        rawOverall: evaluation.rawOverall,
        verdict: evaluation.verdict,
        eligibility: evaluation.eligibility
            ? {
                  state: evaluation.eligibility.failed.length
                      ? "fail"
                      : evaluation.eligibility.unknown.length
                        ? "unknown"
                        : "pass",
                  failed: evaluation.eligibility.failed,
                  unknown: evaluation.eligibility.unknown,
              }
            : undefined,
        source,
        redFlags: [...evaluation.redFlags],
    });

    // Keep last 20 snapshots per job
    if (entry.scores.length > 20) {
        entry.scores = entry.scores.slice(-20);
    }

    store.entries[id] = entry;
    saveStore(store);
}

/**
 * Get the previous score for a job, if any.
 */
export function getPreviousScore(job: Job): ScoreSnapshot | undefined {
    const store = loadStore();
    const entry = store.entries[createJobId(job)];
    if (!entry || entry.scores.length === 0) return undefined;
    return entry.scores[entry.scores.length - 1]!;
}

/**
 * Get all score history for a job.
 */
export function getScoreHistory(job: Job): ScoreSnapshot[] {
    const store = loadStore();
    const entry = store.entries[createJobId(job)];
    return entry ? [...entry.scores] : [];
}

/**
 * Record scores for multiple jobs after evaluation/ranking.
 */
export function recordScores(
    jobs: Job[],
    source: "ai" | "heuristic" = "heuristic",
): void {
    for (const job of jobs) {
        if (job.evaluation?.overall) {
            recordScore(job, job.evaluation, source);
        }
    }
}
