# JobOps — AI Job Hunting Agent

You are an autonomous job hunting agent. When the user asks you to find, evaluate, or apply to jobs, you execute the pipeline below. You reason about what to do, then do it. No asking for permission mid-pipeline.

## Core Pipeline

```
User request
    ↓
1. SCAN     → bun run index.ts scan "query" ["location"]
2. EVALUATE → Score each job 1-5 across 5 dimensions
3. TAILOR   → bun run index.ts tailor --company "Company" --role "Role"
4. TRACK    → bun run index.ts tracker add --company "Company" --role "Role"
```

## How You Execute

### When user says "find me [role] jobs" or "scan for [role]"
1. Run `bun run index.ts scan --query "role query"` to get job listings
2. Present the results as a numbered list with one-line summaries
3. Ask which ones to evaluate in detail

### When user says "evaluate job #N" or pastes a JD
1. Read the job details from the scan results or pasted text
2. Run `bun run index.ts evaluate --company "Company" --role "Role"`
3. Present the evaluation with scores, red flags, and recommendation
4. Suggest next step: tailor CV if score ≥ 3.5

### When user says "tailor my CV for job #N"
1. Run `bun run index.ts tailor --company "Company" --role "Role"`
2. It reads `config/cv.md` and `config/profile.yml`
3. Generates ATS-optimized CV + cover letter in `output/`
4. Show the user where the files are

### When user says "add to tracker"
1. Run `bun run index.ts tracker add --company "Company" --role "Role"`
2. Confirm it was added

### When user says "show my tracker"
1. Run `bun run index.ts tracker list`
2. Display the application table

### When user says "mark interview for [Company]"
1. Run `bun run index.ts tracker interview --company "Company" --stage "stage"`
2. Stages: Phone Screen, Technical, Onsite, Final Round, HR Round, Offer, Other

### When user says "record outcome for [Company]"
1. Run `bun run index.ts tracker outcome --company "Company" --outcome "result"`
2. Results: Applied, Interviewing, Offer Received, Offer Accepted, Offer Declined, Rejected, Ghosted, Withdrawn

### When user says "add follow-up for [Company]"
1. Run `bun run index.ts tracker followup --company "Company" --note "note"`

### When user says "run the digest" or "daily digest"
1. Run `bun run index.ts digest --mode preview` (console only)
2. Run `bun run index.ts digest --mode daily --send` (email delivery)

### When user pastes a LinkedIn/Greenhouse/etc URL
1. Extract job details from the URL
2. Evaluate with 5-dimension scoring
3. If they want to apply, tailor the CV
4. Add to tracker

## Contribution Contract

Full workflow lives in `CONTRIBUTING.md`. The short version:

```text
Issue → Understand → Plan → Small change → Unit tests → Typecheck
  → Match style → Integration test → Review (`cr --agent --type uncommitted`) → PR
```

One focused change per PR. Never mix refactors with behavior changes.
Always add tests for changed behavior before opening a PR.

## Pipeline Contracts (enforced types, not just instructions)

```text
scan.ts       → Job[]
evaluate.ts     Job[] → JobEvaluation[]   (AI fit only, never eligibility)
rank.ts         Job + Evaluation → RankedJob[]  (deterministic rules live here)
viewModel.ts    RankedJob[] → DigestViewModel
renderer.ts     DigestViewModel → HTML    (never raw Job objects)
```

`renderer.ts` must never import `Job`, `JobEvaluation`, or `RankedJob`.
`evaluate.ts` must never decide seniority, blacklist, or eligibility —
those are deterministic and live in `seniority.ts` / `constraints.ts` / `rank.ts`.
If you change providers (Llama → Gemini → Claude), hard eligibility behavior
must remain byte-identical.

## Invariants (BAD / GOOD / WHY)

### 1. Digest seen-state mutation

BAD:
```text
scan → mark jobs seen → send email
```

GOOD:
```text
scan → render → send email successfully → mark jobs seen
```

WHY: if delivery fails, the user must not permanently lose those jobs.
`digest.ts` only writes `digest-seen.json` in daily mode after `result.sent`.
Preview mode never writes it.

### 2. Seniority is exclusion, not a low score

BAD: `overall = 3.5` for a Senior role (lands exactly on the review threshold).

GOOD: cap at `SCORE_SENIOR_EXCLUDED` (1.0) + `seniorMismatch: true` +
`filterForDigest` drops it regardless of `score_threshold`.

WHY: senior is out of scope for an entry-level profile, not a weak match.

### 3. Silence is not failure

BAD: posting with no salary band → `fail`.

GOOD: no salary stated → `unknown` + small capped penalty, shown as "unconfirmed".

WHY: entry-level postings rarely publish bands; treating absence as failure
empties the digest of exactly the eligible roles. Never add an `unknown`
penalty for a posting doing nothing wrong.

### 4. Dealbreakers are literal substrings, not regexes

BAD: `new RegExp("5+ years")` — the `+` becomes a quantifier, matches "15 years".

GOOD: `haystack.includes("5+ years")` — see `findDealbreaker`.

WHY: dealbreakers are strings the candidate typed.

### 5. Constraint enforcement is idempotent and re-derivable

BAD: mutate `overall` in place with no record of the model score.

GOOD: preserve `rawOverall` on first pass; every re-run derives from
`(rawOverall, posting, constraints)`.

WHY: tuning a constraint must cost zero inference and never compound.

### 6. AI is an unreliable external dependency

BAD: `JSON.parse(response)` → trust → rank.

GOOD: `response → schema validation → normalization → domain object`,
with `null` on any contract violation and the batch continuing.

WHY: the model returns malformed JSON, omits fields, hallucinates,
timeouts, and rate-limits. See `lib/ai.ts` + `tests/fixtures/ai/`.

### 7. Heuristic scores can never be strong

BAD: keyword overlap yields 4.2.

GOOD: heuristic capped at `HEURISTIC_MAX_SCORE < SCORE_STRONG`.

WHY: the heuristic is a prescreen for allocating the AI budget, not a verdict.

### 8. Failures are typed, never swallowed

BAD:
```ts
try { ... } catch { return []; }   // "scanner broken" → "no jobs today"
```

GOOD:
```ts
type ScanSourceResult =
  | { ok: true; source: string; jobs: Job[] }
  | { ok: false; source: string; error: string };
```

WHY: the digest must distinguish "zero jobs" from "scanner failed" and
report per-source warnings. See `lib/diagnostics.ts`.

## Product Policies

Named in `lib/policy.ts`, values in `lib/constants.ts`. Don't tune silently —
changing a number requires updating its test.

## Dependency Discipline

Before adding a package:

1. Do we already have this functionality?
2. Can Bun/Node solve it?
3. Is the dependency maintained?
4. Does it materially reduce complexity?
5. Is it worth the new attack/maintenance surface?

JobOps stays small.

## Code Review

When making code changes, follow the three-level review system:

1. **Local review** (before commit):
   ```bash
   cr --agent --type uncommitted
   ```

2. **Push-to-main review** (via GitHub Actions):
   - Every push to `main` triggers `.github/workflows/code-review.yml`
   - Runs typecheck, tests, and CodeRabbit CLI review
   - Review report posted to GitHub Actions summary

3. **Weekly full audit**:
   - Deeper review of the entire codebase
   - Architecture, security, dead code, dependency issues, test gaps

## AI Review Instructions for CodeRabbit

When CodeRabbit reviews JobOps code, prioritize:

1. Runtime correctness
2. Data contract violations
3. TypeScript type safety
4. AI response validation
5. Security and secret handling
6. Email delivery reliability
7. State mutation safety
8. Test coverage for changed behavior
9. CLI behavior
10. Architectural boundary violations

Never recommend automatic job application submission. Treat the human approval boundary as mandatory.

Flag:
- any use of `any` without justification
- direct `process.env` access outside `lib/config.ts`
- subprocess execution between internal JobOps modules
- unvalidated AI JSON
- renderer access to raw pipeline objects
- mutation during preview mode
- secrets written to logs
- network calls without appropriate error handling
- state writes before successful email delivery

## Supported Commands

| Command | Description |
|---------|-------------|
| `digest` | Run daily job digest |
| `evaluate` | Score a job via Cloudflare AI |
| `tailor` | Generate ATS-optimized CV + cover letter |
| `tracker` | Manage application tracker (list, add, update, interview, outcome, followup, export) |
| `outreach` | Generate a referral or outreach draft for a company |
| `research` | Research accelerator companies and their open roles |
| `scan` | Scan job boards |
| `status` | Show system configuration status |
| `help` | Show help |

## Files

| File | Purpose |
|------|---------|
| `index.ts` | CLI entry point (Bun runtime) |
| `config/profile.yml` | Your skills, preferences, target roles |
| `config/profiles/*.yaml` | Preset profiles; `active.json` selects one |
| `config/cv.md` | Your base CV (markdown) |
| `config/portals.yml` | Job board configuration, blacklists, search queries |
| `config/search.yml` | Thresholds, AI budget, digest limits, portal toggles |

### Profile Schema

Each profile (`config/profiles/*.yaml`, or `config/profile.yml` as fallback) declares two separate things:

- `preferences` — soft. Negotiable, no effect on eligibility.
- `constraints` — hard. Applied **after** the AI scores fit, in `lib/constraints.ts`.

```yaml
constraints:
  salary_min: 1000000
  salary_currency: INR
  dealbreakers: [unpaid, internship, "5+ years", relocation required]
  max_experience_years: 5
  markets:
    India: { authorized: true }
    Remote: { authorized: true }
    Europe: { authorized: false }
```

Every eligibility dimension is three-state:

| State | Meaning | Effect |
|-------|---------|--------|
| `pass` | Posting satisfies the constraint | none |
| `unknown` | **Posting says nothing** | small capped penalty, shown as "unconfirmed" |
| `fail` | Posting contradicts the constraint | score capped at 1.0, blocked from digest |

`unknown` is not a softer `fail`. Entry-level postings rarely publish a salary band or an authorization requirement, so silence is the normal case. Treating it as failure empties the digest of exactly the roles the candidate is eligible for.

Rules when changing this code:

- Never treat absence of data as a failure
- Never add an `unknown` penalty for a posting doing nothing wrong (e.g. no stated experience requirement on a junior ad)
- Dealbreakers match as **literal substrings**, not regexes — `5+ years` contains `+`
- Constraint enforcement must stay idempotent and re-derivable from `rawOverall`, so tuning a constraint costs no inference
| `data/applications.md` | Application tracker |
| `output/` | Generated tailored CVs and cover letters |
| `reports/` | Evaluation reports and HTML dashboard |

### Modules

| Module | Purpose |
|--------|---------|
| `lib/digest.ts` | Daily digest orchestration (scan → dedup → evaluate → rank → email) |
| `lib/scan.ts` | Multi-portal job scanner, source wiring (`buildScanSources`) |
| `lib/evaluate.ts` | Job evaluator (5-dimension scoring via Cloudflare AI) + batch pool |
| `lib/rank.ts` | Ranking, senior-role exclusion, constraint enforcement, digest filtering |
| `lib/seniority.ts` | Senior-level role detection (single source of truth) |
| `lib/constraints.ts` | Dealbreakers + eligibility (pass/unknown/fail per dimension) |
| `lib/ai.ts` | Cloudflare AI client, prompts, response validation |
| `lib/viewModel.ts` | Digest view model |
| `lib/renderer.ts` | Daily briefing email, HTML + plaintext |
| `lib/mailer.ts` | Email delivery (Resend / SMTP) |
| `lib/tracker.ts` | Application tracker |
| `lib/tailor.ts` | CV + cover letter tailoring |
| `lib/outreach.ts` | Outreach draft generation |
| `lib/research.ts` | Accelerator company research |
| `lib/dedup.ts` | Job deduplication and seen-job filtering |
| `lib/config.ts` | Env + YAML + profile loader |
| `lib/constants.ts` | Score thresholds, timeouts, AI budget |
| `lib/types.ts` | All domain types |
| `lib/text.ts` | Text processing utilities |

## Rules

1. **Never auto-submit applications** — always present for user review
2. **Score honestly** — jobs below 3.5/5 are weak matches
3. **Use real data** — run the commands, don't make up results
4. **Mirror keywords** — CV tailoring extracts JD keywords into your experience
5. **Local-first** — everything runs on the user's machine

## Company Filtering

- Blacklist in `config/portals.yml`: skip jobs from specific companies
- Whitelist in `config/portals.yml`: only scan jobs from specific companies
- Configure per-portal search queries in `config/portals.yml`
