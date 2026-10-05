# Contributing to JobOps

JobOps is a small, reliable machine: scan → filter → AI evaluate → rank → email.
The goal of this document is to make it hard to accidentally break that machine.

## Workflow

```text
Issue
  ↓
Understand (read README + AGENTS.md, identify affected module)
  ↓
Plan (one focused change — no mixed refactors + behavior changes)
  ↓
Small change
  ↓
Unit tests (add tests for changed behavior first where possible)
  ↓
Typecheck (`bun run typecheck`)
  ↓
Match surrounding style (4-space indent; see note below)
  ↓
Integration test where applicable (`bun test`, digest preview)
  ↓
Review (`cr --agent --type uncommitted`)
  ↓
PR (boring, small, explained)
```

## Before changing code

- Read `README.md` (what JobOps promises) and `AGENTS.md` (how to change it safely).
- Identify the affected module from the pipeline map in `AGENTS.md`.
  `scan.ts` → `Job[]`, `evaluate.ts` → `JobEvaluation[]`, `rank.ts` →
  `RankedJob[]`, `viewModel.ts` → `DigestViewModel`, `renderer.ts` → HTML.
- Create or identify the issue. No drive-by refactors.

## During development

- Make **one focused change** per PR. Example good PR titles:
  - `feat: reject senior jobs before AI evaluation`
  - `fix: preserve seen state when SMTP delivery fails`
  - `test: add seniority ranking regression cases`
- Don't mix refactors with behavior changes.
- Don't add product features when the task is hardening (and vice versa).
- Add or update tests for every behavior change:
  - deterministic rules → unit tests in `tests/`
  - AI parsing → fixtures in `tests/fixtures/ai/`
  - source parsers → fixtures in `tests/fixtures/sources/`
  - email → contract tests in `tests/renderer-contract.test.ts`
  - scoring → golden cases in `tests/fixtures/jobs/` + `tests/golden.test.ts`

## Before PR

```bash
bun run typecheck
bun test
bun run test:evaluation   # AI contract + golden regression
bun run index.ts digest --mode preview   # when digest/rank/render changed
```

Note: `.prettierrc` exists but the repo predates it — `prettier --check .`
fails on untouched files too. Match the surrounding 4-space style for now;
don't reformat unrelated files to satisfy the formatter.

- Inspect the diff: no secrets, no unrelated files, no `any` without justification.
- Explain the behavior change: what changes for the user, what stays identical.
- If you changed a prompt, run the evaluation regression and report
  `before → after` per fixture case.

## Product policies (don't tune silently)

These live in `lib/constants.ts` and `lib/policy.ts`:

| Policy | Value | Why |
|--------|-------|-----|
| Strong match | `≥ 4.0` | High-precision section; the product promise is relevance, not volume |
| Review threshold | `≥ 3.5` | Below this is a weak match; excluded from the strong section |
| Max digest jobs | `10` | An inbox with 30 jobs is a search page, not a briefing |
| AI budget | `25` | Token ceiling; remainder fall back to heuristic (capped below strong) |
| Heuristic ceiling | `< 4.0` | Keyword overlap is a prescreen, never a verdict |

Changing a threshold requires updating its test, not just its number.

## Dependency discipline

Before adding a package:

1. Do we already have this functionality?
2. Can Bun/Node stdlib solve it?
3. Is the dependency maintained?
4. Does it materially reduce complexity?
5. Is it worth the new attack/maintenance surface?

JobOps stays small. Prefer deleting code over adding it.

## AI-generated code rules

- No `any` without a one-line justification.
- No `process.env` outside `lib/config.ts`.
- No subprocess calls between internal modules.
- No unvalidated AI JSON — everything goes through `lib/ai.ts` schema validation.
- No renderer access to raw `Job`/`JobEvaluation` — only `DigestViewModel`.
- No state writes before successful email delivery.
- No swallowed pipeline errors (`catch { return [] }` in scan/rank/digest).
