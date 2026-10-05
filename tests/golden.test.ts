import { describe, expect, test } from "bun:test";
import { deduplicateJobs } from "../lib/dedup";
import { rankJobs, filterForDigest } from "../lib/rank";
import { applyConstraints } from "../lib/constraints";
import type { Job, JobEvaluation } from "../lib/types";
import {
  strongMatchRemote,
  seniorityMismatch,
  locationMismatch,
  irrelevantRole,
  borderlineRole,
  duplicateOfStrong,
} from "./fixtures/jobs";

function scored(job: Job, overall: number): Job {
  const evaluation: JobEvaluation = {
    overall,
    roleFit: overall,
    locationFit: 4,
    growth: 3.5,
    compensationFit: 3.5,
    cultureFit: 3.5,
    verdict: overall >= 4 ? "strong" : overall >= 3.5 ? "review" : overall >= 3 ? "maybe" : "skip",
    recommendation: "fixture",
    whyMatch: [],
    matchedSkills: [],
    redFlags: [],
  };
  return { ...job, evaluation };
}

describe("golden job set", () => {
  test("junior remote match reaches the digest", () => {
    const ranked = rankJobs([scored(strongMatchRemote, 4.2)]);
    expect(filterForDigest(ranked, 10)).toHaveLength(1);
  });

  test("senior role is excluded even with a 4.9 model score", () => {
    const job = scored(seniorityMismatch, 4.9);
    const ranked = rankJobs([job]);
    expect(job.evaluation!.seniorMismatch).toBe(true);
    expect(filterForDigest(ranked, 10)).toHaveLength(0);
  });

  test("unauthorized market fails under declared markets", () => {
    const job = scored(locationMismatch, 4.3);
    applyConstraints(job, {
      markets: { India: { authorized: true }, "United States": { authorized: false } },
    });
    expect(job.evaluation!.eligibility?.failed).toContain("workAuth");
    const ranked = rankJobs([job], {
      constraints: {
        markets: { India: { authorized: true }, "United States": { authorized: false } },
      },
    });
    expect(filterForDigest(ranked, 10)).toHaveLength(0);
  });

  test("dealbreaker role is excluded", () => {
    const job: Job = {
      ...irrelevantRole,
      description: "This is an unpaid internship role.",
    };
    const withScore = scored(job, 4.8);
    const ranked = rankJobs([withScore], {
      constraints: { dealbreakers: ["unpaid", "internship"] },
    });
    expect(withScore.evaluation!.dealbreaker).toBeDefined();
    expect(filterForDigest(ranked, 10)).toHaveLength(0);
  });

  test("weak overlap stays below threshold", () => {
    const job = scored(irrelevantRole, 2.4);
    const ranked = rankJobs([job]);
    expect(ranked.belowThreshold).toHaveLength(1);
    expect(filterForDigest(ranked, 10)).toHaveLength(0);
  });

  test("borderline junior lands in review, not strong", () => {
    const job = scored(borderlineRole, 3.6);
    const ranked = rankJobs([job]);
    expect(ranked.worthReviewing).toHaveLength(1);
    expect(ranked.strongMatches).toHaveLength(0);
  });

  test("duplicate of the strong match is deduped", () => {
    const jobs = [scored(strongMatchRemote, 4.2), scored(duplicateOfStrong, 4.2)];
    const { unique, duplicates } = deduplicateJobs(jobs);
    expect(duplicates).toBe(1);
    expect(unique).toHaveLength(1);
  });
});
