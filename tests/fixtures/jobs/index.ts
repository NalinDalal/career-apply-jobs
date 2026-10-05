import type { Job } from "../../../lib/types";

/**
 * Golden fixtures: manually labelled postings the scoring system must
 * handle correctly. Every change to scoring runs against these — don't
 * judge whether the new system "feels better", measure it.
 *
 * job                            expected bucket
 * -----------------------------------------------
 * Junior Backend @ X             strong (AI 4.x, passes constraints)
 * Senior Backend @ Y             reject (seniorMismatch, never digested)
 * Frontend @ Z (US-only)         reject when markets constrain it
 * AI Engineer (unpaid)           reject (dealbreaker)
 * DevOps (weak overlap)          below threshold
 * Borderline junior              review (3.5–3.9)
 * Duplicate of strong-match      deduped, never double-counted
 */

function base(over: Partial<Job> & Pick<Job, "company" | "title" | "url">): Job {
  return {
    id: `${over.company}::${over.title}::${over.url}`,
    source: "greenhouse",
    description: "Build APIs in TypeScript and Node. Remote. No experience required.",
    remote: true,
    ...over,
  };
}

export const strongMatchRemote: Job = base({
  company: "Acme",
  title: "Junior Backend Engineer",
  url: "https://acme.com/junior-backend",
  location: "Remote",
  description:
    "Junior Backend Engineer. TypeScript, Node, Postgres. Remote. 0-2 years. No visa required.",
  snippet: "Junior Backend Engineer — TypeScript, Node, Postgres, Remote",
  tags: ["typescript", "node", "postgres"],
});

export const seniorityMismatch: Job = base({
  company: "Globex",
  title: "Senior Backend Engineer",
  url: "https://globex.com/senior-backend",
  location: "Remote",
  description: "Senior Backend Engineer. 8+ years with Go and Kubernetes.",
  snippet: "Senior Backend Engineer — 8+ years",
});

export const locationMismatch: Job = base({
  company: "USCorp",
  title: "Frontend Engineer",
  url: "https://uscorp.com/frontend",
  location: "Austin, United States",
  description: "Frontend Engineer in Austin, United States. React and TypeScript.",
  snippet: "Frontend Engineer — Austin, United States",
  remote: false,
});

export const irrelevantRole: Job = base({
  company: "DataEntry Inc",
  title: "Data Entry Assistant",
  url: "https://dataentry.com/assistant",
  location: "Remote",
  description: "Spreadsheets and data entry. No engineering.",
  snippet: "Data entry, spreadsheets",
});

export const borderlineRole: Job = base({
  company: "Borderline",
  title: "Junior Web Developer",
  url: "https://borderline.com/junior-web",
  location: "Remote",
  description: "Junior Web Developer. Some TypeScript. Remote.",
  snippet: "Junior Web Developer — some TypeScript",
});

export const duplicateOfStrong: Job = base({
  company: "Acme",
  title: "Junior Backend Engineer",
  url: "https://acme.com/junior-backend",
  location: "Remote",
  description:
    "Junior Backend Engineer. TypeScript, Node, Postgres. Remote. 0-2 years.",
  snippet: "Junior Backend Engineer — TypeScript, Node, Postgres, Remote",
  tags: ["typescript", "node", "postgres"],
});
