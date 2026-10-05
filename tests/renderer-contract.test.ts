import { describe, expect, test } from "bun:test";
import { buildViewModel } from "../lib/viewModel";
import { renderEmail, renderText } from "../lib/renderer";
import type { Job, JobEvaluation } from "../lib/types";

function mkJob(company: string, title: string, overall: number): Job {
  const evaluation: JobEvaluation = {
    overall,
    roleFit: overall,
    locationFit: 4,
    growth: 4,
    compensationFit: 4,
    cultureFit: 4,
    verdict: overall >= 4 ? "strong" : "review",
    recommendation: "fixture",
    whyMatch: [`Why ${company}`],
    matchedSkills: ["TypeScript"],
    redFlags: [],
  };
  return {
    id: `${company}::${title}::https://${company}.com/${title}`,
    source: "greenhouse",
    title,
    company,
    location: "Remote",
    url: `https://${company}.com/${title}`,
    description: "desc",
    snippet: "snippet",
    remote: true,
    evaluation,
  };
}

describe("email contract", () => {
  test("5 strong + 5 review render all digest sections", () => {
    const jobs = [
      ...Array.from({ length: 5 }, (_, i) => mkJob(`Strong${i}`, `Engineer ${i}`, 4.2)),
      ...Array.from({ length: 5 }, (_, i) => mkJob(`Review${i}`, `Dev ${i}`, 3.6)),
    ];
    const vm = buildViewModel(jobs, { totalScanned: 100, freshCount: 10, unscoredCount: 0 });
    const html = renderEmail(vm);

    expect(vm.summary.strongMatches).toBe(5);
    expect(vm.summary.worthReviewing).toBe(5);
    expect(html).toContain("Today's best match");
    expect(html).toContain("More worth your time");
    expect(html).toContain("Strong0");
    expect(renderText(vm)).toContain("TODAY'S BEST MATCH");
  });

  test("hero CTA names the company", () => {
    const vm = buildViewModel([mkJob("Linear", "Frontend Engineer", 4.4)], {
      totalScanned: 10,
      freshCount: 1,
      unscoredCount: 0,
    });
    expect(renderEmail(vm)).toContain("Apply to Linear");
  });

  test("renderer consumes the view model, not raw pipeline objects", async () => {
    const src = await Bun.file("lib/renderer.ts").text();
    expect(src).not.toMatch(/from ["']\.\/types["'].*\bJob\b/);
    // Allowed: DigestViewModel only. Raw Job/JobEvaluation/RankedJob must not appear as imports.
    expect(src).not.toContain("JobEvaluation");
    expect(src).not.toContain("RankedJob");
    expect(src).toContain("DigestViewModel");
  });
});
