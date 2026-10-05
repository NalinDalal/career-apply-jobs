/**
 * lib/discovery.ts — Automatic company and job-source discovery
 *
 * Discovers company career pages and detects the underlying job-board
 * technology (Greenhouse, Lever, Ashby, Workday, etc.).
 *
 * The useful idea from find-me-a-freaking-job is automatic source discovery:
 * instead of maintaining only a fixed list of job portals, JobOps can discover
 * company-specific career pages and recognize the underlying job-board
 * technology, then register them for future scans.
 */

import { fetchWithTimeout } from "./scan";
import { FETCH_TIMEOUT_MS } from "./constants";

// ─── ATS detection patterns ───────────────────────────────────

const ATS_PATTERNS: Array<{
    name: string;
    re: RegExp;
    urlPattern?: RegExp;
}> = [
    {
        name: "greenhouse",
        re: /greenhouse\.io|boards\.greenhouse\.io|greenhouse\.js/i,
        urlPattern: /boards\.greenhouse\.io/i,
    },
    {
        name: "lever",
        re: /lever\.co|jobs\.lever\.co|api\.lever\.co/i,
        urlPattern: /jobs\.lever\.co/i,
    },
    {
        name: "ashby",
        re: /ashbyhq\.com|jobs\.ashbyhq\.com/i,
        urlPattern: /jobs\.ashbyhq\.com/i,
    },
    {
        name: "workday",
        re: /workday\.com|my\.workday\.com|wd5\.myworkdayjobs\.com/i,
        urlPattern: /my\.workday\.com|wd\d+\.myworkdayjobs\.com/i,
    },
    {
        name: "recruitee",
        re: /recruitee\.com/i,
        urlPattern: /\.recruitee\.com/i,
    },
    {
        name: "smartrecruiters",
        re: /smartrecruiters\.com/i,
        urlPattern: /jobs\.smartrecruiters\.com/i,
    },
    {
        name: "indeed",
        re: /indeed\.com/i,
    },
    {
        name: "linkedin",
        re: /linkedin\.com\/jobs/i,
    },
];

// ─── Careers URL candidates ───────────────────────────────────

const CAREERS_PATH_CANDIDATES = [
    "/careers",
    "/jobs",
    "/join-us",
    "/work-with-us",
    "/open-positions",
    "/openings",
    "/hiring",
    "/team",
    "/about/careers",
    "/company/careers",
    "/en/careers",
];

// ─── Types ────────────────────────────────────────────────────

export interface DiscoveredSource {
    company: string;
    careersUrl: string;
    ats: string | null;
    detected: boolean;
}

export interface DiscoveryResult {
    discovered: DiscoveredSource[];
    errors: string[];
}

// ─── Detection ────────────────────────────────────────────────

function detectAts(text: string, url: string): string | null {
    for (const ats of ATS_PATTERNS) {
        if (ats.urlPattern && ats.urlPattern.test(url)) return ats.name;
        if (ats.re.test(text)) return ats.name;
    }
    return null;
}

// ─── Company discovery ────────────────────────────────────────

/**
 * Try common careers paths for a company domain.
 */
export async function discoverCompanyCareers(
    company: string,
    baseDomain?: string,
): Promise<DiscoveredSource[]> {
    const results: DiscoveredSource[] = [];
    const domain = baseDomain || guessDomain(company);

    if (!domain) return results;

    for (const path of CAREERS_PATH_CANDIDATES) {
        const url = `https://${domain}${path}`;
        try {
            const res = await fetchWithTimeout(url, {}, FETCH_TIMEOUT_MS);
            if (!res.ok) continue;

            const text = await res.text();
            const ats = detectAts(text, url);

            // Only record the first successful hit per company
            results.push({
                company,
                careersUrl: url,
                ats,
                detected: Boolean(ats),
            });
            break;
        } catch {
            // try next path
        }
    }

    return results;
}

/**
 * Guess a company domain from its name.
 */
export function guessDomain(company: string): string | null {
    const cleaned = company
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "")
        .replace(/^(the|a|an)\s+/i, "")
        .trim();

    if (!cleaned) return null;

    // Common known mappings
    const known: Record<string, string> = {
        google: "google.com",
        alphabet: "about.google",
        microsoft: "microsoft.com",
        amazon: "amazon.jobs",
        aws: "aws.amazon.com",
        apple: "apple.com",
        meta: "meta.com",
        facebook: "meta.com",
        netflix: "netflix.com",
        stripe: "stripe.com",
        github: "github.com",
        gitlab: "about.gitlab.com",
        docker: "docker.com",
        redhat: "redhat.com",
        hpe: "hpe.com",
        intel: "intel.com",
        ibm: "ibm.com",
        salesforce: "salesforce.com",
        adobe: "adobe.com",
        uber: "uber.com",
        lyft: "lyft.com",
        airbnb: "airbnb.com",
        twitter: "x.com",
        x: "x.com",
        linkedin: "linkedin.com",
        zapier: "zapier.com",
        notion: "notion.so",
        figma: "figma.com",
        canva: "canva.com",
        atlassian: "atlassian.com",
        shopify: "shopify.com",
        spotify: "spotify.com",
        slack: "slack.com",
        zoom: "zoom.us",
        twilio: "twilio.com",
        datadog: "datadoghq.com",
        mongodb: "mongodb.com",
        redis: "redis.io",
        elastic: "elastic.co",
        hashicorp: "hashicorp.com",
        terraform: "hashicorp.com",
        cloudflare: "cloudflare.com",
        vercel: "vercel.com",
        netlify: "netlify.com",
        digitalocean: "digitalocean.com",
        linode: "linode.com",
        gcp: "cloud.google.com",
        azure: "azure.microsoft.com",
        openai: "openai.com",
        anthropic: "anthropic.com",
        mistral: "mistral.ai",
        cohere: "cohere.com",
        perplexity: "perplexity.ai",
        linear: "linear.app",
        supabase: "supabase.com",
        railway: "railway.app",
        render: "render.com",
        fly: "fly.io",
        heroku: "heroku.com",
    };

    const lower = cleaned.toLowerCase();
    if (known[lower]) return known[lower];

    // Try common patterns
    const noSpace = cleaned.replace(/\s+/g, "");
    return `${noSpace}.com`;
}

/**
 * Detect ATS from a URL or HTML snippet.
 */
export function detectAtsFromUrl(url: string): string | null {
    for (const ats of ATS_PATTERNS) {
        if (ats.urlPattern && ats.urlPattern.test(url)) return ats.name;
    }
    return null;
}

/**
 * Discover sources for a list of companies.
 */
export async function discoverSources(
    companies: string[],
): Promise<DiscoveryResult> {
    const discovered: DiscoveredSource[] = [];
    const errors: string[] = [];

    // Run in batches of 5 to avoid hammering domains
    const batchSize = 5;
    for (let i = 0; i < companies.length; i += batchSize) {
        const batch = companies.slice(i, i + batchSize);
        const results = await Promise.allSettled(
            batch.map((c) => discoverCompanyCareers(c)),
        );

        for (let j = 0; j < results.length; j++) {
            const r = results[j]!;
            if (r.status === "fulfilled" && r.value.length > 0) {
                discovered.push(...r.value);
            } else if (r.status === "rejected") {
                errors.push(`${batch[j]}: ${r.reason}`);
            }
        }
    }

    return { discovered, errors };
}
