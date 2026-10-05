import { describe, expect, test } from "bun:test";
import { buildRunDiagnostics } from "../lib/diagnostics";
import { POLICY, assertPolicyInvariants } from "../lib/policy";
import type { Job } from "../lib/types";

function mkJob(company: string, overall?: number): Job {
  return {
    id: `${company}::T::https://${company}.com`,
    source: "remoteok",
    title: "T",
    company,
    url: `https://${company}.com`,
    description: "desc",
    remote: true,
    ...(overall !== undefined
      ? {
          evaluation: {
            overall,
            roleFit: 4,
            locationFit: 4,
            growth: 4,
            compensationFit: 4,
            cultureFit: 4,
            verdict: "strong" as const,
            recommendation: "x",
            whyMatch: [],
            matchedSkills: [],
            redFlags: [],
          },
        }
      : {}),
  };
}

describe("run diagnostics", () => {
  test("distinguishes empty digest causes", () => {
    const d = buildRunDiagnostics({
      runId: "2026-10-05",
      scannedJobs: [mkJob("A", 4.2), mkJob("B", 3.6)],
      duplicates: 2,
      freshCount: 1,
      aiEvaluated: 2,
      digestJobs: [mkJob("A", 4.2)],
      emailSent: true,
      jobsMarkedSeen: 1,
      sourceResults: [
        { ok: true, source: "greenhouse", jobs: [mkJob("A", 4.2)] },
        { ok: false, source: "workday", error: "timeout" },
      ],
    });
    expect(d.scanned).toBe(4);
    expect(d.duplicates).toBe(2);
    expect(d.alreadySeen).toBe(1);
    expect(d.strong).toBe(1);
    expect(d.emailSent).toBe(true);
    expect(d.perSource).toHaveLength(2);
    expect(d.perSource[1]!.error).toBe("timeout");
  });

  test("all sources failing is visible, not 'no jobs today'", () => {
    const d = buildRunDiagnostics({
      scannedJobs: [],
      duplicates: 0,
      freshCount: 0,
      aiEvaluated: 0,
      digestJobs: [],
      emailSent: false,
      jobsMarkedSeen: 0,
      sourceResults: [{ ok: false, source: "greenhouse", error: "500" }],
    });
    expect(d.scanned).toBe(0);
    expect(d.perSource[0]!.error).toBe("500");
  });
});

describe("product policy", () => {
  test("thresholds hold their documented relationships", () => {
    assertPolicyInvariants();
    expect(POLICY.strongMatchThreshold).toBe(4.0);
    expect(POLICY.reviewThreshold).toBe(3.5);
    expect(POLICY.heuristicCeiling).toBeLessThan(POLICY.strongMatchThreshold);
  });
});
