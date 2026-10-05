/**
 * lib/runHistory.ts — Audit trail for every digest/scan run
 *
 * Writes a structured runs/YYYY-MM-DDTHH-MM-SS/ directory containing:
 *   scan.json        — raw scan result (sources, counts, errors)
 *   evaluations/     — per-job evaluation JSON
 *   prompts/         — per-job AI prompt text
 *   responses/       — per-job raw AI response
 *   summary.md       — human-readable run summary
 */

import { writeFileSync, existsSync, mkdirSync } from "fs";
import { resolve, dirname } from "path";
import type { ScanResult, Job, DigestResult } from "./types";
import { ROOT } from "./config";

const RUNS_DIR = resolve(ROOT, "runs");

export interface RunRecord {
    timestamp: string;
    dateDir: string;
    runDir: string;
}

/**
 * Create a new run directory under runs/YYYY-MM-DDTHH-MM-SS/
 */
export function createRunRecord(): RunRecord {
    const now = new Date();
    const datePrefix = now.toISOString().replace(/T/, "-").replace(/:/g, "-").split(".")[0]!;
    const dateDir = now.toISOString().split("T")[0]!;
    const runDir = resolve(RUNS_DIR, dateDir, datePrefix);

    mkdirSync(runDir, { recursive: true });
    mkdirSync(resolve(runDir, "evaluations"), { recursive: true });
    mkdirSync(resolve(runDir, "prompts"), { recursive: true });
    mkdirSync(resolve(runDir, "responses"), { recursive: true });

    return { timestamp: now.toISOString(), dateDir, runDir };
}

function slugify(text: string): string {
    return text
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 60) || "job";
}

/**
 * Save the scan result for a run.
 */
export function saveScanResult(record: RunRecord, scan: ScanResult): void {
    const payload = {
        timestamp: record.timestamp,
        sources: scan.sources,
        jobCount: scan.jobs.length,
        errors: scan.errors,
        jobs: scan.jobs.map((j) => ({
            id: j.id,
            company: j.company,
            title: j.title,
            location: j.location,
            url: j.url,
            source: j.source,
            postedAt: j.postedAt,
        })),
    };
    writeFileSync(
        resolve(record.runDir, "scan.json"),
        JSON.stringify(payload, null, 2),
    );
}

/**
 * Save per-job AI artifacts for auditability.
 */
export function saveJobArtifacts(
    record: RunRecord,
    job: Job,
    promptText: string,
    rawResponse: string,
): void {
    const base = slugify(`${job.company}-${job.title}`);
    if (promptText) {
        writeFileSync(
            resolve(record.runDir, "prompts", `${base}.txt`),
            promptText,
        );
    }
    if (rawResponse) {
        writeFileSync(
            resolve(record.runDir, "responses", `${base}.json`),
            rawResponse,
        );
    }
    if (job.evaluation) {
        const { url, snippet, postedAt, tags, remote, compensation, source } = job;
        const payload = {
            id: job.id,
            company: job.company,
            title: job.title,
            location: job.location,
            url,
            source,
            postedAt,
            remote,
            snippet,
            tags,
            compensation,
            evaluation: job.evaluation,
        };
        writeFileSync(
            resolve(record.runDir, "evaluations", `${base}.json`),
            JSON.stringify(payload, null, 2),
        );
    }
}

/**
 * Save a human-readable run summary.
 */
export function saveRunSummary(
    record: RunRecord,
    result: DigestResult,
    extra?: Record<string, unknown>,
): void {
    const lines: string[] = [];
    lines.push(`# JobOps Run Summary`);
    lines.push(``);
    lines.push(`- Timestamp: ${record.timestamp}`);
    lines.push(`- Run dir: ${record.runDir}`);
    lines.push(`- Scanned: ${result.scanned}`);
    lines.push(`- Fresh: ${result.fresh}`);
    lines.push(`- Digest jobs: ${result.digestJobs}`);
    lines.push(`- Unscored: ${result.unscored}`);
    lines.push(`- Research companies: ${result.researchCompanies}`);
    lines.push(`- Sent: ${result.sent}`);
    if (result.provider) lines.push(`- Provider: ${result.provider}`);
    lines.push(`- Mode: ${result.mode}`);
    if (extra && Object.keys(extra).length) {
        lines.push(``);
        lines.push(`## Extra`);
        for (const [k, v] of Object.entries(extra)) {
            lines.push(`- ${k}: ${JSON.stringify(v)}`);
        }
    }
    writeFileSync(resolve(record.runDir, "summary.md"), lines.join("\n"));
}

/**
 * Ensure the runs directory exists (call at startup if desired).
 */
export function ensureRunsDir(): void {
    mkdirSync(RUNS_DIR, { recursive: true });
}
