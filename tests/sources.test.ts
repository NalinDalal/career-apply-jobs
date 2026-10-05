import { describe, expect, test } from "bun:test";
import {
  parseGreenhouseJobs,
  parseLeverJobs,
  parseAshbyJobs,
  parseWellfoundHtml,
} from "../lib/scan";

describe("source parsers (fixtures)", () => {
  test("greenhouse: maps title/company/url", () => {
    const jobs = parseGreenhouseJobs(
      "Acme",
      [
        {
          title: "Software Engineer",
          absolute_url: "https://boards.greenhouse.io/acme/jobs/1",
          content: "Build things.",
          location: { name: "Remote" },
          updated_at: "2026-09-01",
        },
      ],
      "Remote",
    );
    expect(jobs).toHaveLength(1);
    expect(jobs[0]!.title).toBe("Software Engineer");
    expect(jobs[0]!.company).toBe("Acme");
    expect(jobs[0]!.url).toBe("https://boards.greenhouse.io/acme/jobs/1");
    expect(jobs[0]!.source).toBe("greenhouse");
  });

  test("lever: maps text/hostedUrl/categories", () => {
    const jobs = parseLeverJobs(
      "Globex",
      [
        {
          text: "Backend Engineer",
          hostedUrl: "https://jobs.lever.co/globex/abc",
          descriptionPlain: "Go and Postgres.",
          categories: { location: "Remote" },
          createdAt: 1725000000000,
        },
      ],
      "Remote",
    );
    expect(jobs).toHaveLength(1);
    expect(jobs[0]!.title).toBe("Backend Engineer");
    expect(jobs[0]!.company).toBe("Globex");
    expect(jobs[0]!.url).toBe("https://jobs.lever.co/globex/abc");
    expect(jobs[0]!.remote).toBe(true);
  });

  test("ashby: maps title/jobUrl/isRemote", () => {
    const jobs = parseAshbyJobs(
      "Initech",
      [
        {
          title: "Frontend Engineer",
          jobUrl: "https://jobs.ashbyhq.com/initech/xyz",
          descriptionHtml: "<p>React.</p>",
          location: "Remote",
          isRemote: true,
          publishedAt: "2026-09-10",
        },
      ],
      "Remote",
    );
    expect(jobs).toHaveLength(1);
    expect(jobs[0]!.title).toBe("Frontend Engineer");
    expect(jobs[0]!.url).toBe("https://jobs.ashbyhq.com/initech/xyz");
    expect(jobs[0]!.remote).toBe(true);
  });

  test("wellfound: extracts jobs from HTML", () => {
    const html = `
      <a href="/jobs/acme-junior-backend-123">Junior Backend Engineer</a>
      <span>Acme • </span>
      <span class="text-gray-700">Remote only • United States • $70k</span>
    `;
    const jobs = parseWellfoundHtml(html);
    expect(jobs.length).toBeGreaterThanOrEqual(1);
    expect(jobs[0]!.title).toContain("Junior Backend");
    expect(jobs[0]!.company).toBe("Acme");
    expect(jobs[0]!.url).toContain("wellfound.com/jobs/");
  });

  test("wellfound: skips non-job links", () => {
    const jobs = parseWellfoundHtml(`<a href="/jobs/x">Create profile</a>`);
    expect(jobs).toHaveLength(0);
  });
});
