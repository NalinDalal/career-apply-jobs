/**
 * lib/scan.ts — Multi-portal job scanner
 *
 * Searches job boards and returns typed Job objects.
 * This is the entry point for the scanning pipeline.
 */

import type {
    Job,
    JobSource,
    ScanOptions,
    ScanResult,
    ScanSource,
    ScanSourceResult,
    SearchConfigInput,
} from "./types";
import { createJobId } from "./types";
import { loadSearchConfig, loadPortalsConfig } from "./config";
import { FETCH_TIMEOUT_MS, SNIPPET_MAX_LENGTH } from "./constants";
import { normalizeLocation, stripHtml } from "./text";
import { z } from "zod";

function safePostedAt(raw: unknown): string | undefined {
    if (!raw) return undefined;
    try {
        const d = new Date(String(raw));
        if (Number.isNaN(d.getTime())) return undefined;
        return d.toISOString().split("T")[0];
    } catch {
        return undefined;
    }
}

const JobSchema = z.object({
    id: z.string().min(1),
    source: z.enum([
        "remoteok",
        "arbeitnow",
        "findwork",
        "remotive",
        "freehire",
        "greenhouse",
        "lever",
        "ashby",
        "linkedin",
        "wellfound",
        "unknown",
    ]),
    title: z.string().min(1),
    company: z.string().min(1),
    url: z.string().min(1),
    description: z.string(),
    remote: z.boolean(),
});

function isValidJob(j: Job): boolean {
    return JobSchema.safeParse(j).success;
}

// ─── Fetch helper ─────────────────────────────────────────────

export async function fetchWithTimeout(
    url: string,
    opts: RequestInit = {},
    ms: number = FETCH_TIMEOUT_MS,
): Promise<Response> {
    return fetch(url, {
        ...opts,
        signal: AbortSignal.timeout(ms),
    });
}

// ─── Source adapters ──────────────────────────────────────────

async function scanRemoteOK(query: string, location: string): Promise<Job[]> {
    const jobs: Job[] = [];
    try {
        const res = await fetchWithTimeout("https://remoteok.com/api", {
            headers: { "User-Agent": "JobOps/1.0" },
        });
        if (!res.ok) return jobs;

        const data = (await res.json()) as Array<Record<string, unknown>>;
        for (const item of data) {
            if (!item.position || !item.company) continue;
            const job: Job = {
                id: "",
                title: String(item.position),
                company: String(item.company),
                location: normalizeLocation(String(item.location || "Remote")),
                url: item.apply
                    ? String(item.apply)
                    : `https://remoteok.com/remote-jobs/${item.id}`,
                description: String(item.description || ""),
                snippet: String(item.description || "").substring(
                    0,
                    SNIPPET_MAX_LENGTH,
                ),
                postedAt: safePostedAt(item.date),
                source: "remoteok",
                remote: true,
                tags: Array.isArray(item.tags) ? item.tags.map(String) : [],
            };
            job.id = createJobId(job);
            jobs.push(job);
        }
    } catch (e) {
        console.warn(`RemoteOK scan failed: ${e}`);
    }
    return jobs;
}

async function scanArbeitnow(query: string, location: string): Promise<Job[]> {
    const jobs: Job[] = [];
    try {
        const res = await fetchWithTimeout(
            "https://www.arbeitnow.com/api/job-board-api",
        );
        if (!res.ok) return jobs;

        const data = (await res.json()) as {
            data?: Array<Record<string, unknown>>;
        };
        for (const item of data.data || []) {
            const job: Job = {
                id: "",
                title: String(item.title || ""),
                company: String(item.company_name || ""),
                location: normalizeLocation(String(item.location || "")),
                url: String(item.url || ""),
                description: String(item.description || ""),
                snippet: String(item.description || "").substring(
                    0,
                    SNIPPET_MAX_LENGTH,
                ),
                postedAt: safePostedAt(item.created_at),
                source: "arbeitnow",
                remote: Boolean(item.remote),
                tags: Array.isArray(item.tags) ? item.tags.map(String) : [],
            };
            job.id = createJobId(job);
            jobs.push(job);
        }
    } catch (e) {
        console.warn(`Arbeitnow scan failed: ${e}`);
    }
    return jobs;
}

async function scanFindwork(query: string, location: string): Promise<Job[]> {
    const jobs: Job[] = [];
    try {
        const res = await fetchWithTimeout("https://findwork.dev/api/jobs/", {
            headers: { "User-Agent": "JobOps/1.0" },
        });
        if (!res.ok) return jobs;

        const data = (await res.json()) as {
            results?: Array<Record<string, unknown>>;
        };
        for (const item of data.results || []) {
            const job: Job = {
                id: "",
                title: String(item.role || ""),
                company: String(item.company_name || ""),
                location: normalizeLocation(String(item.location || "")),
                url: String(item.url || ""),
                description: String(item.text || ""),
                snippet: String(item.text || "").substring(
                    0,
                    SNIPPET_MAX_LENGTH,
                ),
                postedAt: safePostedAt(item.date_posted),
                source: "findwork",
                remote: Boolean(item.remote),
                tags: Array.isArray(item.employment_type)
                    ? [String(item.employment_type)]
                    : [],
            };
            job.id = createJobId(job);
            jobs.push(job);
        }
    } catch (e) {
        console.warn(`Findwork scan failed: ${e}`);
    }
    return jobs;
}

async function scanRemotive(query: string, location: string): Promise<Job[]> {
    const jobs: Job[] = [];
    try {
        const res = await fetchWithTimeout(
            "https://remotive.com/api/remote-jobs?limit=100",
        );
        if (!res.ok) return jobs;

        const data = (await res.json()) as {
            jobs?: Array<Record<string, unknown>>;
        };
        for (const item of data.jobs || []) {
            const job: Job = {
                id: "",
                title: String(item.title || ""),
                company: String(item.company_name || ""),
                location: normalizeLocation(
                    String(item.candidate_required_location || ""),
                ),
                url: String(item.url || ""),
                description: String(item.description || ""),
                snippet: String(item.description || "").substring(
                    0,
                    SNIPPET_MAX_LENGTH,
                ),
                postedAt: safePostedAt(item.publication_date),
                source: "remotive",
                remote: true,
                tags: Array.isArray(item.tags) ? item.tags.map(String) : [],
            };
            job.id = createJobId(job);
            jobs.push(job);
        }
    } catch (e) {
        console.warn(`Remotive scan failed: ${e}`);
    }
    return jobs;
}

async function scanFreehire(query: string, location: string): Promise<Job[]> {
    const jobs: Job[] = [];
    try {
        const res = await fetchWithTimeout("https://freehire.me/api/v1/jobs", {
            headers: { "User-Agent": "JobOps/1.0" },
        });
        if (!res.ok) return jobs;

        const data = (await res.json()) as {
            jobs?: Array<Record<string, unknown>>;
        };
        for (const item of data.jobs || []) {
            const job: Job = {
                id: "",
                title: String(item.title || ""),
                company: String(item.company || ""),
                location: normalizeLocation(String(item.location || "")),
                url: String(item.url || ""),
                description: String(item.description || ""),
                snippet: String(item.description || "").substring(
                    0,
                    SNIPPET_MAX_LENGTH,
                ),
                postedAt: safePostedAt(item.posted_at),
                source: "freehire",
                remote: Boolean(item.remote),
                tags: Array.isArray(item.tags) ? item.tags.map(String) : [],
            };
            job.id = createJobId(job);
            jobs.push(job);
        }
    } catch (e) {
        console.warn(`Freehire scan failed: ${e}`);
    }
    return jobs;
}

// ─── Greenhouse / Lever / Ashby scanners ──────────────────────

/**
 * Pure parsers — no network. Each takes raw API/HTML payloads and returns
 * `Job[]` so `tests/sources.test.ts` can pin them with fixtures. Job board
 * HTML changes far more often than core code; when a parser breaks, the
 * fixture test names the source.
 */

export function parseGreenhouseJobs(
    boardName: string,
    items: Array<Record<string, unknown>>,
    fallbackLocation: string,
): Job[] {
    const jobs: Job[] = [];
    for (const item of items) {
        const job: Job = {
            id: "",
            title: String(item.title || ""),
            company: boardName,
            location: normalizeLocation(
                String(
                    (item.location as Record<string, unknown>)?.name ||
                        fallbackLocation,
                ),
            ),
            url: String(item.absolute_url || ""),
            description: String(item.content || ""),
            snippet: String(item.content || "").substring(0, SNIPPET_MAX_LENGTH),
            postedAt: safePostedAt(item.updated_at),
            source: "greenhouse",
            remote: Boolean(item.remote),
            tags: [],
        };
        job.id = createJobId(job);
        jobs.push(job);
    }
    return jobs;
}

export function parseLeverJobs(
    boardName: string,
    items: Array<Record<string, unknown>>,
    fallbackLocation: string,
): Job[] {
    const jobs: Job[] = [];
    for (const item of items) {
        const job: Job = {
            id: "",
            title: String(item.text || ""),
            company: boardName,
            location: normalizeLocation(
                String(
                    (item.categories as Record<string, unknown>)?.location ||
                        fallbackLocation,
                ),
            ),
            url: String(item.hostedUrl || ""),
            description: String(item.descriptionPlain || ""),
            snippet: String(item.descriptionPlain || "").substring(
                0,
                SNIPPET_MAX_LENGTH,
            ),
            postedAt: safePostedAt(item.createdAt),
            source: "lever",
            remote: String(
                (item.categories as Record<string, unknown>)?.location || "",
            )
                .toLowerCase()
                .includes("remote"),
            tags: [],
        };
        job.id = createJobId(job);
        jobs.push(job);
    }
    return jobs;
}

export function parseAshbyJobs(
    boardName: string,
    items: Array<Record<string, unknown>>,
    fallbackLocation: string,
): Job[] {
    const jobs: Job[] = [];
    for (const item of items) {
        const job: Job = {
            id: "",
            title: String(item.title || ""),
            company: boardName,
            location: normalizeLocation(String(item.location || fallbackLocation)),
            url: String(item.jobUrl || ""),
            description: String(item.descriptionHtml || ""),
            snippet: String(item.descriptionHtml || "").substring(
                0,
                SNIPPET_MAX_LENGTH,
            ),
            postedAt: safePostedAt(item.publishedAt),
            source: "ashby",
            remote: Boolean(item.isRemote),
            tags: [],
        };
        job.id = createJobId(job);
        jobs.push(job);
    }
    return jobs;
}

export function parseWellfoundHtml(html: string): Job[] {
    const jobs: Job[] = [];
    const re =
        /<a[^>]+href="\/jobs\/([^"]+)"[^>]*>([^<]+)<\/a>[\s\S]*?<span[^>]*>([^<]+?)(?:<!--[^>]*>)?\s*•\s*<\/span>[\s\S]*?<span[^>]*class="text-gray-700"[^>]*>([^<]+)/g;
    let m: RegExpExecArray | null;
    let count = 0;
    while ((m = re.exec(html)) !== null && count < 35) {
        const slug = m[1]!;
        const title = m[2]!.trim().replace(/&amp;/g, "&");
        const company = m[3]!.trim();
        const metaRaw = m[4]!.trim();
        if (!title || !company || title === "Create profile") continue;
        const parts = metaRaw.split("•").map((p) => p.trim());
        const mode = parts[0] || "";
        const locPart = parts[1] || mode;
        const isRemote = /remote/i.test(metaRaw);
        const location = normalizeLocation(
            locPart || (isRemote ? "Remote" : mode),
        );
        const url = `https://wellfound.com/jobs/${slug}`;
        const snippet = `${title} at ${company} — ${metaRaw}`.substring(
            0,
            SNIPPET_MAX_LENGTH,
        );
        const job: Job = {
            id: "",
            title,
            company,
            location,
            url,
            description: snippet,
            snippet,
            postedAt: undefined,
            source: "wellfound",
            remote: isRemote,
            tags: [],
        };
        job.id = createJobId(job);
        if (!jobs.some((j) => j.id === job.id)) {
            jobs.push(job);
            count++;
        }
    }
    return jobs;
}

async function scanGreenhouse(query: string, location: string): Promise<Job[]> {
    const jobs: Job[] = [];
    const portalsConfig = loadPortalsConfig();

    for (const board of portalsConfig.greenhouse) {
        const slug = (board.slug || board.name).toLowerCase();
        try {
            const res = await fetchWithTimeout(
                `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs`,
            );
            if (!res.ok) continue;

            const data = (await res.json()) as {
                jobs?: Array<Record<string, unknown>>;
            };
            jobs.push(
                ...parseGreenhouseJobs(board.name, data.jobs || [], location),
            );
        } catch (e) {
            console.warn(`Greenhouse ${board.name} scan failed: ${e}`);
        }
    }
    return jobs;
}

async function scanLever(query: string, location: string): Promise<Job[]> {
    const jobs: Job[] = [];
    const portalsConfig = loadPortalsConfig();

    for (const board of portalsConfig.lever) {
        const slug = (board.slug || board.name).toLowerCase();
        try {
            const res = await fetchWithTimeout(
                `https://api.lever.co/v0/postings/${slug}?mode=json`,
            );
            if (!res.ok) continue;

            const data = (await res.json()) as Array<Record<string, unknown>>;
            jobs.push(...parseLeverJobs(board.name, data, location));
        } catch (e) {
            console.warn(`Lever ${board.name} scan failed: ${e}`);
        }
    }
    return jobs;
}

async function scanWellfound(
    _query: string,
    _location: string,
): Promise<Job[]> {
    // Wellfound startup jobs — SSR HTML at /jobs embeds listings; no API key needed.
    // Fetch the main jobs feed (remote role pages are JS-heavy, /jobs is static).
    const pageUrl = "https://wellfound.com/jobs";
    try {
        const res = await fetchWithTimeout(pageUrl, {
            headers: {
                "User-Agent":
                    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
                Accept: "text/html,application/xhtml+xml",
            },
        });
        if (!res.ok) return [];
        const html = await res.text();
        return parseWellfoundHtml(html);
    } catch (e) {
        console.warn(`Wellfound scan failed: ${e}`);
    }
    return [];
}

async function scanAshby(query: string, location: string): Promise<Job[]> {
    const jobs: Job[] = [];
    const portalsConfig = loadPortalsConfig();

    for (const board of portalsConfig.ashby) {
        const slug = (board.slug || board.name).toLowerCase();
        try {
            const res = await fetchWithTimeout(
                `https://api.ashbyhq.com/posting-api/job-board/${slug}?includeCompensation=true`,
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({}),
                },
            );
            if (!res.ok) continue;

            const data = (await res.json()) as {
                jobs?: Array<Record<string, unknown>>;
            };
            jobs.push(...parseAshbyJobs(board.name, data.jobs || [], location));
        } catch (e) {
            console.warn(`Ashby ${board.name} scan failed: ${e}`);
        }
    }
    return jobs;
}

// ─── Filtering ────────────────────────────────────────────────

/**
 * Case-insensitive, word-boundary-safe containment.
 *
 * Plain `includes()` is unsafe for these terms: "Lead" also matches
 * "Leadership" and "Manager" also matches "management", so titles like
 * "Leadership Development Engineer" were discarded.
 */
function matchesTerm(haystack: string, term: string): boolean {
    const t = term.trim().toLowerCase();
    if (!t) return false;
    const escaped = t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // Anchor only where the term begins/ends on a word character, so phrases
    // like "5+ years" still match.
    const left = /^\w/.test(t) ? "\\b" : "";
    const right = /\w$/.test(t) ? "\\b" : "";
    return new RegExp(`${left}${escaped}${right}`).test(haystack);
}

function matchesTitleFilters(
    job: Job,
    searchConfig: ReturnType<typeof loadSearchConfig>,
    portalsConfig: ReturnType<typeof loadPortalsConfig>,
): boolean {
    const title = job.title.toLowerCase();
    const desc = (job.description || job.snippet || "").toLowerCase();
    const haystack = `${title} ${desc}`;

    // Positive filters are permissive: matching on the description only
    // admits more candidates, never fewer, so a vague title is not lost.
    const pos = portalsConfig.title_filter?.positive || [];
    const neg = portalsConfig.title_filter?.negative || [];
    if (pos.length > 0 && !pos.some((p) => haystack.includes(p.toLowerCase())))
        return false;

    // search.yml include_titles — permissive. Deliberately plain substring:
    // boundary matching here rejected descriptions like "Software Engineering
    // team" (the term ends mid-word), which cost 43 real candidates. Being
    // too loose on an inclusive filter only admits extra jobs.
    if (
        searchConfig.include_titles.length > 0 &&
        !searchConfig.include_titles.some((t) =>
            haystack.includes(t.toLowerCase()),
        )
    )
        return false;

    // Exclusions are the opposite direction: a false positive here silently
    // deletes a job the candidate wanted. Senior words like "staff", "lead"
    // and "manager" are everyday nouns in posting copy ("join a staff of
    // engineers", "led by three principal engineers"), so these must match the
    // TITLE alone and on word boundaries.
    if (neg.some((n) => matchesTerm(title, n))) return false;
    if (searchConfig.exclude_titles.some((t) => matchesTerm(title, t)))
        return false;

    return true;
}

function matchesCompanyFilters(
    job: Job,
    portalsConfig: ReturnType<typeof loadPortalsConfig>,
): boolean {
    const company = job.company.toLowerCase();
    const wl = portalsConfig.whitelist;
    const bl = portalsConfig.blacklist;
    if (wl?.enabled && wl.companies.length > 0) {
        return wl.companies.some((c) => company.includes(c.toLowerCase()));
    }
    if (bl?.enabled && bl.companies.length > 0) {
        if (bl.companies.some((c) => company.includes(c.toLowerCase())))
            return false;
    }
    return true;
}

function matchesAgeFilter(job: Job, maxAgeDays: number): boolean {
    if (!maxAgeDays || maxAgeDays <= 0) return true;
    if (!job.postedAt) return true;
    const posted = new Date(job.postedAt).getTime();
    if (Number.isNaN(posted)) return true;
    const ageMs = Date.now() - posted;
    return ageMs <= maxAgeDays * 86400000;
}

function matchesQuery(job: Job, query: string): boolean {
    if (!query || query === "auto" || query === "software engineer")
        return true;
    const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return true;
    const hay =
        `${job.title} ${job.description || ""} ${job.snippet || ""} ${(job.tags || []).join(" ")}`.toLowerCase();
    return tokens.some((t) => hay.includes(t));
}

export function filterJobs(jobs: Job[], query: string): Job[] {
    const searchConfig = loadSearchConfig();
    const portalsConfig = loadPortalsConfig();
    return jobs.filter(
        (j) =>
            matchesTitleFilters(j, searchConfig, portalsConfig) &&
            matchesCompanyFilters(j, portalsConfig) &&
            matchesAgeFilter(j, searchConfig.max_age_days) &&
            matchesQuery(j, query),
    );
}

// ─── Source wiring ────────────────────────────────────────────

/**
 * Build the list of scanners to run, each paired with the source it produces.
 *
 * Each scanner carries its own identity. The names previously lived in a second
 * array matched to the scanners by position, so disabling any portal shifted
 * every name after it — an error from Greenhouse would be reported as
 * "remoteok". Adding an ATS is now one entry here instead of two arrays that
 * must stay in lockstep.
 *
 * Pure: the `run` closures are not invoked, so this is testable without
 * network access or a mutated config file.
 */
export function buildScanSources(
    portals: SearchConfigInput["portals"],
    query: string,
    location: string,
): ScanSource[] {
    const sources: ScanSource[] = [];

    if (portals.api_portals) {
        sources.push(
            { source: "remoteok", run: () => scanRemoteOK(query, location) },
            { source: "arbeitnow", run: () => scanArbeitnow(query, location) },
            { source: "findwork", run: () => scanFindwork(query, location) },
            { source: "remotive", run: () => scanRemotive(query, location) },
            { source: "freehire", run: () => scanFreehire(query, location) },
        );
    }

    if (portals.greenhouse) {
        sources.push({
            source: "greenhouse",
            run: () => scanGreenhouse(query, location),
        });
    }
    if (portals.lever) {
        sources.push({ source: "lever", run: () => scanLever(query, location) });
    }
    if (portals.ashby) {
        sources.push({ source: "ashby", run: () => scanAshby(query, location) });
    }
    if (portals.wellfound) {
        sources.push({
            source: "wellfound",
            run: () => scanWellfound(query, location),
        });
    }

    return sources;
}

// ─── Main scan function ───────────────────────────────────────

export async function scanJobs(options: ScanOptions = {}): Promise<ScanResult> {
    const config = loadSearchConfig();
    const result: ScanResult = { jobs: [], sources: [], errors: [] };

    const query = options.query || config.custom_query || "software engineer";
    const location = options.location || "Remote";

    console.log(`Scanning with query="${query}" location="${location}"`);

    const sources = buildScanSources(config.portals, query, location);

    const results = await Promise.allSettled(sources.map((s) => s.run()));

    // Typed per-source outcomes: "zero jobs" and "scanner failed" must never
    // collapse into each other. The digest reports the failures as warnings.
    const sourceResults: ScanSourceResult[] = results.map((r, i) => {
        const sourceName = sources[i]!.source;
        if (r.status === "fulfilled") {
            return { ok: true as const, source: sourceName, jobs: r.value };
        }
        const reason = r.reason instanceof Error ? r.reason.message : String(r.reason);
        return { ok: false as const, source: sourceName, error: reason };
    });

    for (const sr of sourceResults) {
        if (sr.ok) {
            result.jobs.push(...sr.jobs);
            result.sources.push(sr.source);
        } else {
            result.errors.push(`${sr.source}: ${sr.error}`);
            console.warn(`Scan source failed [${sr.source}]: ${sr.error}`);
        }
    }

    if (sourceResults.length > 0 && result.sources.length === 0) {
        console.warn(
            `All ${sourceResults.length} scan sources failed — digest will report warnings, not "no jobs today".`,
        );
    }
    result.sourceResults = sourceResults;

    // contract validation — drop malformed API rows
    const preValidate = result.jobs.length;
    result.jobs = result.jobs.filter(isValidJob);
    if (preValidate !== result.jobs.length)
        console.log(`Dropped ${preValidate - result.jobs.length} invalid rows`);

    const preFilter = result.jobs.length;
    result.jobs = filterJobs(result.jobs, query);
    const filtered = preFilter - result.jobs.length;
    if (filtered > 0)
        console.log(`Filtered ${filtered} jobs by title/company/age/query`);

    console.log(
        `Scanned ${result.jobs.length} jobs from ${result.sources.length} sources`,
    );
    return result;
}

// ─── CLI entry point ──────────────────────────────────────────

if (import.meta.main) {
    const args = process.argv.slice(2);
    const mock = args.includes("--mock");
    const query = args.find((a) => !a.startsWith("--")) || "software engineer";

    const result = await scanJobs({ query, mock });
    console.log(JSON.stringify(result.jobs, null, 2));
}
