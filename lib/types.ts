/**
 * lib/types.ts — All domain types consolidated
 *
 * Single source of truth for all type definitions.
 */

// ─── Job types ───────────────────────────────────────────────────

export type JobSource =
    | "remoteok"
    | "arbeitnow"
    | "findwork"
    | "remotive"
    | "freehire"
    | "greenhouse"
    | "lever"
    | "ashby"
    | "linkedin"
    | "wellfound"
    | "unknown";

export interface Compensation {
    currency?: string;
    min?: number;
    max?: number;
    period?: "hourly" | "daily" | "monthly" | "yearly";
    raw?: string;
}

export interface Job {
    id: string;
    source: JobSource;
    title: string;
    company: string;
    location?: string;
    url: string;
    description: string;
    snippet?: string;
    postedAt?: string;
    remote: boolean;
    compensation?: Compensation;
    tags?: string[];
    evaluation?: JobEvaluation;
}

export function createJobId(
    job: Pick<Job, "company" | "title" | "url">,
): string {
    return `${job.company}::${job.title}::${job.url}`;
}

// ─── Evaluation types ────────────────────────────────────────────

export type Verdict = "strong" | "review" | "maybe" | "skip";

export interface JobEvaluation {
    overall: number;
    /**
     * Pre-exclusion score from the model, preserved so deterministic rules can
     * be re-applied after tuning without spending another request.
     */
    rawOverall?: number;
    /**
     * Set when the posting is senior-level and therefore out of scope for an
     * entry-level / early-career profile. Enforced by `filterForDigest`
     * independently of the configured score threshold.
     */
    seniorMismatch?: boolean;
    /**
     * Set when a declared dealbreaker matched. Distinct from `seniorMismatch`:
     * seniority is inferred from the profile's target level, whereas
     * dealbreakers are an explicit list the candidate writes.
     */
    dealbreaker?: string;
    roleFit: number;
    locationFit: number;
    growth: number;
    compensationFit: number;
    cultureFit: number;
    verdict: Verdict;
    recommendation: string;
    whyMatch: string[];
    matchedSkills: string[];
    redFlags: string[];
    /**
     * Can the candidate actually take this role, independent of how well the
     * role fits. Absent when no constraints are declared, so existing profiles
     * and heuristic-scored jobs are unaffected.
     */
    eligibility?: EligibilityReport;
}

export type EligibilityState = "pass" | "unknown" | "fail";

export type EligibilityDimension =
    | "salary"
    | "workAuth"
    | "experience"
    | "location";

export interface EligibilityCheck {
    dimension: EligibilityDimension;
    state: EligibilityState;
    /** Human-readable justification, e.g. "posting states no band". */
    detail: string;
}

export interface EligibilityReport {
    checks: EligibilityCheck[];
    /**
     * The single failing dimension, when there is exactly one. A job can fail
     * on several dimensions at once, so this is for display only — never gate
     * on it.
     */
    failed: EligibilityDimension[];
    /**
     * Dimensions the posting does not address. The common case: most sources
     * publish no salary and no authorization requirement, so `unknown` must
     * not be treated as `fail`.
     */
    unknown: EligibilityDimension[];
}

export function worstEligibilityState(report: EligibilityReport): EligibilityState {
    if (report.failed.length > 0) return "fail";
    if (report.unknown.length > 0) return "unknown";
    return "pass";
}

/** Config block declaring hard constraints and preferences. */
export interface Constraints {
    /** Annual floor, in `currency`. Omitted means salary is not constrained. */
    salary_min?: number;
    salary_currency?: string;
    /**
     * Substrings that disqualify a posting. Matched against the title,
     * snippet and description.
     */
    dealbreakers?: string[];
    /** Skills whose absence from the posting should not be a pass. */
    must_have?: string[];
    /** Markets the candidate has work authorization for. */
    markets?: Record<string, { authorized?: boolean; remote?: boolean }>;
    /** Max years of experience the posting may require. */
    max_experience_years?: number;
    /** Points deducted per `unknown` dimension. */
    unknown_penalty?: number;
}

export function scoreToVerdict(score: number): Verdict {
    if (score >= 4.0) return "strong";
    if (score >= 3.5) return "review";
    if (score >= 3.0) return "maybe";
    return "skip";
}

export function verdictLabel(verdict: Verdict): string {
    switch (verdict) {
        case "strong":
            return "Strong Apply";
        case "review":
            return "Review";
        case "maybe":
            return "Maybe";
        case "skip":
            return "Skip";
    }
}

export function topLabel(score: number): string {
    if (score >= 4.0) return "Top match";
    return "Highest-ranked";
}

// ─── Profile types ───────────────────────────────────────────────

export interface Candidate {
    name: string;
    email?: string;
    github?: string;
    linkedin?: string;
    phone?: string;
}

export interface OutreachConfig {
    short_dm?: string;
    long_dm?: string;
    linkedin_titles?: string[];
}

export interface ProfileSkills {
    languages?: string[];
    frameworks?: string[];
    databases?: string[];
    devops?: string[];
    tools?: string[];
}

export interface ProfileExperience {
    level?: string;
    /**
     * Number of years, or a range as written in the profile ("0-2", "1+").
     * Both appear in real profiles, so this is a union rather than a number —
     * typing it as `number` forced the prompt to ignore a range silently.
     */
    years?: number | string;
}

export interface Profile {
    candidate: Candidate;
    target_roles: string[];
    target_locations: string[];
    skills: ProfileSkills;
    experience?: ProfileExperience;
    outreach: OutreachConfig;
    preferences?: Record<string, unknown>;
    /**
     * Hard constraints — dealbreakers, salary floor, work authorization.
     *
     * Kept out of `preferences` on purpose. `preferences` is an untyped
     * bag that nothing reads; a constraint that lives there is indistinguishable
     * from a preference, which is how "must never apply" quietly becomes
     * "nice to have".
     */
    constraints?: Constraints;
    autonomy_level?: string;
}

// ─── Application tracker types ──────────────────────────────────

export type ApplicationStatus =
    | "Applied"
    | "Interviewing"
    | "Offer Received"
    | "Offer Accepted"
    | "Offer Declined"
    | "Rejected"
    | "Ghosted"
    | "Withdrawn";

export type InterviewStage =
    | "Phone Screen"
    | "Technical"
    | "Onsite"
    | "Final Round"
    | "HR Round"
    | "Offer"
    | "Other";

export interface Interview {
    stage: InterviewStage;
    date?: string;
    notes?: string;
}

export interface FollowUp {
    date: string;
    note: string;
}

export interface Application {
    company: string;
    role: string;
    status: ApplicationStatus;
    appliedAt?: string;
    interviews: Interview[];
    followUps: FollowUp[];
    outcome?: string;
    notes?: string;
}

// ─── Digest types ────────────────────────────────────────────────

export interface DigestViewModel {
    date: DigestDate;
    profile: DigestProfile;
    summary: DigestSummary;
    topMatches: DigestMatch[];
    heroJob: DigestMatch | null;
    moreJobs: DigestMatch[];
    whyJobOps: WhyJobOpsSection | null;
    peopleToContact: OutreachGroup[];
    marketSignal: SkillSignal | null;
    yourMove: YourMoveAction[];
    acceleratorResearch: AcceleratorResearchSection | null;
    footer: DigestFooter;
}

export interface WhyJobOpsSection {
    matchReasons: string[];
    requirementMatches: string[];
    missingRequirements: string[];
}

export interface YourMoveAction {
    label: string;
    url: string;
    reason: string;
    priority: 1 | 2 | 3;
}

export interface AcceleratorResearchSection {
    accelerators: Array<{
        name: string;
        batch: string;
        companies: Array<{
            name: string;
            url: string;
            careersUrl: string;
            techStack: string[];
            tags: string[];
        }>;
    }>;
    totalCompanies: number;
}

export interface DigestDate {
    full: string;
    long: string;
    short: string;
}

export interface DigestProfile {
    name: string;
    targetRoles: string[];
    targetLocations: string[];
}

export interface DigestSummary {
    totalScanned: number;
    freshCount: number;
    strongMatches: number;
    worthReviewing: number;
    newCompanies: number;
}

export interface DigestMatch {
    rank: number;
    company: string;
    title: string;
    location: string;
    posted: string;
    url: string;
    isRemote: boolean;
    compensation: string | undefined;
    score: MatchScore;
    /**
     * Whether the candidate can take the role, separate from how well it fits.
     * Null when the profile declares no constraints.
     */
    eligibility: MatchEligibility | null;
    verdict: string;
    label: string;
    whyMatch: string[];
    matchedSkills: string[];
    recommendation: string;
    redFlags: string[];
    snippet: string;
    whyJobOps?: string;
}

export interface MatchScore {
    overall: number;
    roleFit: number;
    location: number;
    growth: number;
    compensation: number;
    culture: number;
}

export interface MatchEligibility {
    state: "pass" | "unknown" | "fail";
    /** One line per dimension, e.g. "salary · not disclosed". */
    lines: string[];
}

export interface DigestAction {
    label: string;
    url: string;
    reason: string;
}

export interface OutreachGroup {
    company: string;
    roles: string[];
    roleCount: number;
    peopleSearchUrls: PeopleSearchUrl[];
    outreachBlurb?: string;
}

export interface PeopleSearchUrl {
    title: string;
    url: string;
}

export interface SkillSignal {
    skill: string;
    frequency: number;
    count: number;
    currentLevel: string;
    marketDemand: "High" | "Medium" | "Low";
}

export interface DigestFooter {
    scanned: number;
    filtered: number;
    unscoredCount: number;
}

// ─── Research types ──────────────────────────────────────────────

export interface AcceleratorCompany {
    name: string;
    url: string;
    careersUrl: string;
    accelerator: string;
    batch: string;
    tags: string[];
    techStack: string[];
    description: string;
}

export interface AcceleratorResult {
    name: string;
    slug: string;
    batch: string;
    companies: AcceleratorCompany[];
    error?: string;
}

export interface ResearchResult {
    accelerators: AcceleratorResult[];
    totalCompanies: number;
    errors: string[];
    timestamp: string;
}

// ─── Outreach types ──────────────────────────────────────────────

export interface OutreachOptions {
    company: string;
    role?: string;
    companyUrl?: string;
    companyDescription?: string;
    techStack?: string[];
    accelerator?: string;
    format?: "short-dm" | "long-dm" | "email";
    output?: boolean;
}

export interface OutreachDraft {
    company: string;
    role: string;
    format: string;
    subject?: string;
    body: string;
    savedPath?: string;
}

// ─── Tailor types ────────────────────────────────────────────────

export interface TailorOptions {
    company: string;
    role: string;
    description?: string;
}

export interface TailorResult {
    cvPath: string;
    coverLetterPath: string;
}

// ─── Tracker types ───────────────────────────────────────────────

export interface TrackerRow {
    num: string;
    company: string;
    role: string;
    status: string;
    applied: string;
    score: string;
    lastUpdate: string;
    interviewStage: string;
    outcome: string;
    followupDate: string;
    followupNote: string;
}

// ─── Scan types ──────────────────────────────────────────────────

export interface ScanOptions {
    query?: string;
    location?: string;
    mock?: boolean;
}

export interface ScanResult {
    jobs: Job[];
    sources: string[];
    errors: string[];
    /** Typed per-source outcomes; present when scanned via `scanJobs`. */
    sourceResults?: ScanSourceResult[];
}

/**
 * Per-source outcome. Distinguishes "zero jobs" from "scanner failed":
 * a rejected source must surface as a digest warning, never as silence.
 */
export type ScanSourceResult =
    | { ok: true; source: string; jobs: Job[] }
    | { ok: false; source: string; error: string };

/** Structured per-run pipeline counts for debugging an empty digest. */
export interface RunDiagnostics {
    runId: string;
    scanned: number;
    duplicates: number;
    alreadySeen: number;
    eligible: number;
    aiEvaluated: number;
    strong: number;
    review: number;
    emailSent: boolean;
    jobsMarkedSeen: number;
    perSource: Array<{ source: string; jobs: number; error?: string }>;
}

/**
 * A scanner paired with the source it produces.
 *
 * The name travels with the scanner instead of living in a parallel array
 * matched by position, so toggling a portal off cannot shift the reported
 * identity of every scanner after it.
 */
export interface ScanSource {
    source: JobSource;
    run: () => Promise<Job[]>;
}

// ─── Rank types ──────────────────────────────────────────────────

export interface RankOptions {
    minScore?: number;
    maxJobs?: number;
}

export interface RankResult {
    strongMatches: Job[];
    worthReviewing: Job[];
    belowThreshold: Job[];
    unscored: Job[];
}

/**
 * A job paired with its finalized evaluation.
 *
 * Produced by `rank.ts` only. `viewModel.ts` consumes `RankedJob[]`;
 * it must not re-derive scores from bare `Job` objects.
 */
export interface RankedJob {
    job: Job;
    evaluation: JobEvaluation;
    rank: number;
}

// ─── Dedup types ─────────────────────────────────────────────────

export interface DedupResult {
    unique: Job[];
    duplicates: number;
}

// ─── Config types ────────────────────────────────────────────────

export interface SearchConfigInput {
    include_titles: string[];
    exclude_titles: string[];
    locations: string[];
    allow_remote: boolean;
    max_age_days: number;
    score_threshold: number;
    max_per_digest: number;
    portals: {
        api_portals: boolean;
        greenhouse: boolean;
        lever: boolean;
        ashby: boolean;
        linkedin: boolean;
        instahyre: boolean;
        wellfound: boolean;
    };
    query_mode: "auto" | "custom";
    custom_query: string;
    mock_mode: boolean;
}

export interface PortalEntry {
    name: string;
    slug: string;
    url?: string;
    enabled?: boolean;
}

export interface PortalsConfigInput {
    greenhouse: PortalEntry[];
    lever: PortalEntry[];
    ashby: PortalEntry[];
    blacklist?: { enabled: boolean; companies: string[] };
    whitelist?: { enabled: boolean; companies: string[] };
    title_filter?: { positive: string[]; negative: string[] };
    search_queries?: Array<{
        name: string;
        query: string;
        location: string;
        enabled: boolean;
    }>;
}

// ─── Env types ───────────────────────────────────────────────────

export interface Env {
    cloudflareApiKey?: string;
    cloudflareAccountId?: string;
    cloudflareModel: string;
    resendApiKey?: string;
    mailFrom?: string;
    mailTo?: string;
    smtpHost?: string;
    smtpPort?: number;
    smtpUser?: string;
    smtpPass?: string;
    ollamaUrl?: string;
    ollamaModel?: string;
}

// ─── Raw accelerator config ──────────────────────────────────────

export interface RawAccelerator {
    name: string;
    slug: string;
    enabled?: boolean;
    batch_urls: Array<{ url: string; batch: string; label: string }>;
    company_list_url: string;
    careers_pattern: string;
    tags?: string[];
}

export interface RawResearchConfig {
    accelerators: RawAccelerator[];
    research?: {
        max_companies_per_accelerator?: number;
        include_careers_urls?: boolean;
        include_tech_stack_hints?: boolean;
        output_dir?: string;
        outreach_dir?: string;
    };
}

// ─── Digest orchestration ────────────────────────────────────────

export interface DigestOptions {
    mode: string;
    query: string;
    max: number;
    evaluate: number;
    mock: boolean;
    research: boolean;
}

export interface DigestResult {
    scanned: number;
    fresh: number;
    digestJobs: number;
    unscored: number;
    researchCompanies: number;
    sent: boolean;
    provider?: "resend" | "smtp";
    mode: string;
}

export interface ViewModelOptions {
    dateStr?: string;
    totalScanned?: number;
    freshCount?: number;
    unscoredCount?: number;
    acceleratorResearch?: AcceleratorResearchSection | null;
}

// ─── Email ───────────────────────────────────────────────────────

export interface EmailOptions {
    subject: string;
    text: string;
    html: string;
}

export interface MailResult {
    sent: boolean;
    provider?: "resend" | "smtp";
}

// ─── AI types ────────────────────────────────────────────────────

export interface AIEvaluationPrompt {
    skills: string;
    targetRoles: string;
    targetLocations: string;
    experience: string;
    salary: string;
    job: {
        title: string;
        company: string;
        location: string;
        description: string;
    };
    /**
     * Seniority guidance, derived from the profile rather than hardcoded.
     *
     * Previously the literal string "Junior/Entry-level (0-2 years)" sat in
     * this prompt, so editing `experience.level` in profile.yml silently left
     * the model being told the old level.
     */
    experienceNote: string;
    /**
     * Declared dealbreakers, so the model can explain a skip instead of
     * scoring a posting the deterministic layer will discard anyway.
     */
    constraintNote?: string;
}

export interface AIEvaluationResult {
    overall: number;
    roleFit: number;
    locationFit: number;
    growth: number;
    compFit: number;
    cultureFit: number;
    entryLevelFit?: number;
    recommendation: string;
    /** Model-supplied reasons this posting fits, max 3. Shown in the email. */
    whyMatch?: string[];
    /** Model-supplied skills from the candidate's list this job uses, max 5. */
    matchedSkills?: string[];
    redFlags: string[];
}
