/**
 * lib/renderer.ts — Daily briefing email (editorial, not carded)
 *
 * Skillset: house-style + craft-floor + ui-core/build
 * - No eyebrow (craft-floor ban). Headings speak.
 * - Whitespace separates, not cards. One card only (featured).
 * - One accent (#111), neutral 9-stop, 4.5:1 contrast, system font.
 * - Type: -0.02em display, 0.14em small caps only for brand, 65ch measure.
 * - Mobile: stats 2+2, list full-width.
 */

import type { DigestViewModel } from "./types";
import { SCORE_STRONG, SCORE_REVIEW } from "./constants";
import { escapeHtml } from "./text";

const F =
    '-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif';
const S = {
    bg: "#f5f5f7",
    card: "#ffffff",
    ink: "#111111",
    body: "#2b2b2e",
    muted: "#6e6e73",
    faint: "#6e6e73",
    line: "#e8e8ed",
    subLine: "#f0f0f3",
    accent: "#111111",
    success: "#1a7f37",
    warn: "#925400",
    danger: "#b42318",
    tagBg: "#f2f2f5",
    tagBd: "#e8e8ec",
    r: "10px",
};

// ── tiny atoms ──

function tinyLabel(text: string): string {
    return `<p style="margin:0;font-family:${F};font-size:10px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:${S.faint};">${escapeHtml(text)}</p>`;
}

function sectionTitle(text: string): string {
    return `<p style="margin:0 0 14px;font-family:${F};font-size:13px;font-weight:600;color:${S.ink};line-height:1.3;letter-spacing:-0.01em;">${escapeHtml(text)}</p>`;
}

function hairline(): string {
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0;"><tr><td style="border-top:1px solid ${S.line};line-height:1px;font-size:0;padding:0;">&nbsp;</td></tr></table>`;
}

function tag(text: string): string {
    return `<span style="display:inline-block;background:${S.tagBg};border:1px solid ${S.tagBd};border-radius:999px;padding:2px 8px;margin:0 5px 5px 0;font-family:${F};font-size:11px;font-weight:500;color:${S.muted};line-height:14px;white-space:nowrap;">${escapeHtml(text)}</span>`;
}

function scoreBadge(v: number): string {
    const color =
        v >= SCORE_STRONG ? S.success : v >= SCORE_REVIEW ? S.warn : S.muted;
    const bg =
        v >= SCORE_STRONG ? "#dcfce7" : v >= SCORE_REVIEW ? "#fef3c7" : S.tagBg;
    return `<span style="display:inline-block;background:${bg};border-radius:999px;padding:3px 8px;font-family:${F};font-size:11px;font-weight:700;color:${color};letter-spacing:0.01em;">${v.toFixed(1)} / 5</span>`;
}

/**
 * Eligibility line: can the candidate take this role, distinct from fit.
 *
 * Only shown when the profile declares constraints and something is unresolved
 * or failing. A posting that passes every check says nothing useful, so it gets
 * no line rather than a row of green ticks.
 */
function eligibilityLine(
    m: DigestViewModel["heroJob"],
): string {
    const e = m?.eligibility;
    if (!e || e.state === "pass") return "";
    const color = e.state === "fail" ? S.danger : S.faint;
    const text =
        e.state === "fail"
            ? `Not eligible · ${e.lines
                  .filter((l) => l.includes("fail"))
                  .map((l) => l.split(" — ")[0])
                  .join(", ")}`
            : `Unconfirmed · ${e.lines
                  .filter((l) => l.includes("unknown"))
                  .map((l) => l.split(" — ")[1])
                  .join(" · ")}`;
    return `<p style="margin:6px 0 0;font-family:${F};font-size:11px;color:${color};line-height:1.5;">${escapeHtml(text)}</p>`;
}

function verdictText(v: string, score: number): string {
    const color =
        score >= SCORE_STRONG
            ? S.success
            : score >= SCORE_REVIEW
              ? S.warn
              : S.muted;
    return `<span style="font-family:${F};font-size:10px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:${color};">${escapeHtml(v)}</span>`;
}

// ── sections ──

function greeting(vm: DigestViewModel): string {
    const name = vm.profile.name || "there";
    const matches = vm.summary.strongMatches + vm.summary.worthReviewing;
    // The numbers live in the stats row below. Restating them here made the
    // same four figures appear twice within three lines of each other.
    return `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 22px;">
    <tr><td style="padding:0;">
      ${tinyLabel("JobOps")}
      <p style="margin:5px 0 0;font-family:${F};font-size:24px;font-weight:700;color:${S.ink};line-height:1.1;letter-spacing:-0.025em;">Your job search, distilled.</p>
      <p style="margin:10px 0 0;font-family:${F};font-size:13px;color:${S.body};line-height:1.55;max-width:65ch;">Good morning, ${escapeHtml(name)}. ${matches ? `${matches} worth your time today.` : "Nothing worth your time today."}</p>
    </td></tr>
  </table>`;
}

function stats(vm: DigestViewModel): string {
    const s = vm.summary;
    const strongColor = s.strongMatches > 0 ? S.success : S.ink;
    const reviewColor = s.worthReviewing > 0 ? S.ink : S.muted;

    // Fresh only earns a column when it says something Scanned did not. When
    // every scanned job is new (a cold start, or a quiet board) the two figures
    // are identical and the column is pure echo.
    const columns: Array<{ label: string; value: number; color: string }> = [
        { label: "Scanned", value: s.totalScanned, color: S.ink },
    ];
    if (s.freshCount !== s.totalScanned) {
        columns.push({ label: "Fresh", value: s.freshCount, color: S.ink });
    }
    columns.push(
        { label: "Strong", value: s.strongMatches, color: strongColor },
        { label: "To review", value: s.worthReviewing, color: reviewColor },
    );

    const width = (100 / columns.length).toFixed(4).replace(/\.?0+$/, "");
    const cells = columns
        .map((c) => `<td style="width:${width}%;text-align:center;padding:8px 4px;vertical-align:top;">
            <p style="margin:0;font-family:${F};font-size:24px;font-weight:700;color:${c.color};line-height:1;letter-spacing:-0.02em;">${c.value}</p>
            <p style="margin:6px 0 0;font-family:${F};font-size:10px;font-weight:600;letter-spacing:0.1em;text-transform:uppercase;color:${S.faint};">${c.label}</p>
          </td>`)
        .join(`<td style="width:1px;background:${S.line};font-size:0;line-height:0;padding:0;">&nbsp;</td>`);

    return `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="stats" style="margin:0 0 28px;">
    <tr><td style="padding:0;">
      ${hairline()}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:14px 0;">
        <tr>${cells}</tr>
      </table>
      ${hairline()}
    </td></tr>
  </table>`;
}

function featured(m: DigestViewModel["heroJob"], vm: DigestViewModel): string {
    if (!m) return "";
    const tags = m.matchedSkills.slice(0, 5).map(tag).join("");
    const why = m.whyMatch.length
        ? `<p style="margin:10px 0 0;font-family:${F};font-size:12px;color:${S.muted};line-height:1.6;">${escapeHtml(m.whyMatch.join(" · "))}</p>`
        : "";
    const warn = m.redFlags.length
        ? `<p style="margin:10px 0 0;font-family:${F};font-size:11px;color:${S.danger};line-height:1.6;"><span style="font-weight:700;">Watch:</span> ${escapeHtml(m.redFlags.join(" · "))}</p>`
        : "";
    const posted = m.posted !== "Unknown" ? ` · ${escapeHtml(m.posted)}` : "";
    const comp = m.compensation ? ` · ${escapeHtml(m.compensation)}` : "";
    const eligible = eligibilityLine(m);
    // No second reasoning block here. "Why JobOps picked this" used to restate
    // the whyMatch line and the skill tags directly above it, and its
    // "missing requirements" were simply the complement of the matched-skill
    // list, which says nothing about the posting.
    const whySection = "";
    return `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 28px;">
    <tr><td>
      ${sectionTitle("Today's best match")}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="hero" style="background:${S.card};border:1px solid ${S.line};border-radius:${S.r};overflow:hidden;">
        <tr><td style="padding:24px 20px 20px;">
          <p style="margin:0 0 14px;">${scoreBadge(m.score.overall)} <span style="margin-left:10px;">${verdictText(m.verdict, m.score.overall)}</span></p>
          <p style="margin:0;font-family:${F};font-size:20px;font-weight:700;color:${S.ink};line-height:1.25;letter-spacing:-0.02em;">${escapeHtml(m.title)}</p>
          <p style="margin:4px 0 0;font-family:${F};font-size:14px;font-weight:500;color:${S.body};">${escapeHtml(m.company)}</p>
          <p style="margin:8px 0 0;font-family:${F};font-size:11px;color:${S.faint};">${escapeHtml(m.location)}${posted}${comp}</p>
          ${tags ? `<div style="margin:14px 0 0;">${tags}</div>` : ""}
          ${eligible}
          ${why}
          ${warn}
          ${m.snippet ? `<p style="margin:14px 0 0;font-family:${F};font-size:12.5px;color:${S.body};line-height:1.65;max-width:65ch;">${escapeHtml(m.snippet)}</p>` : ""}
          ${whySection}
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0 0;">
            <tr>
              <td>
                <!--[if mso]><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="${S.accent}" style="border-radius:8px;padding:10px 16px;"><![endif]-->
                <a href="${escapeHtml(m.url)}" style="display:inline-block;font-family:${F};font-size:13px;font-weight:600;color:#ffffff;background:${S.accent};padding:11px 18px;border-radius:8px;text-decoration:none;mso-padding-alt:11px 18px;">Apply to ${escapeHtml(m.company)} →</a>
                <!--[if mso]></td></tr></table><![endif]-->
              </td>
            </tr>
          </table>
        </td></tr>
      </table>
    </td></tr>
  </table>`;
}

function moreMatches(matches: DigestViewModel["moreJobs"]): string {
    if (!matches.length) return "";
    const rows = matches
        .map((m) => {
            const tags = m.matchedSkills.slice(0, 3).map(tag).join("");
            const flag = m.redFlags.length
                ? `<p style="margin:6px 0 0;font-family:${F};font-size:11px;color:${S.danger};line-height:1.5;">${escapeHtml(m.redFlags[0]!)}</p>`
                : "";
            const comp = m.compensation
                ? ` · ${escapeHtml(m.compensation)}`
                : "";
            // Compact rows show a one-word signal only. The detail belongs to
            // the hero card; repeating it ten times would bury the titles.
            const elig = m.eligibility && m.eligibility.state !== "pass"
                ? `<p style="margin:4px 0 0;font-family:${F};font-size:10.5px;color:${m.eligibility.state === "fail" ? S.danger : S.faint};">${m.eligibility.state === "fail" ? "Not eligible" : "Eligibility unconfirmed"}</p>`
                : "";
            return `
      <tr>
        <td style="padding:14px 0;border-top:1px solid ${S.subLine};vertical-align:top;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td style="vertical-align:top;width:42px;padding-right:12px;">
                <p style="margin:0;font-family:${F};font-size:14px;font-weight:700;color:${S.ink};letter-spacing:-0.01em;">${m.score.overall.toFixed(1)}</p>
                <p style="margin:1px 0 0;font-family:${F};font-size:9px;color:${S.faint};">/ 5</p>
              </td>
              <td style="vertical-align:top;">
                <p style="margin:0;font-family:${F};font-size:13px;font-weight:600;color:${S.ink};line-height:1.35;letter-spacing:-0.01em;"><a href="${escapeHtml(m.url)}" style="color:${S.ink};text-decoration:none;">${escapeHtml(m.title)}</a></p>
                <p style="margin:3px 0 0;font-family:${F};font-size:12px;color:${S.muted};">${escapeHtml(m.company)}</p>
                <p style="margin:6px 0 0;font-family:${F};font-size:10.5px;color:${S.faint};">${escapeHtml(m.location)} · ${escapeHtml(m.posted)}${comp}</p>
                ${tags ? `<div style="margin:8px 0 0;">${tags}</div>` : ""}
                ${elig}
                ${flag}
              </td>
              <td style="vertical-align:top;text-align:right;white-space:nowrap;padding-left:12px;">
                ${verdictText(m.verdict, m.score.overall)}
                <p style="margin:10px 0 0;"><a href="${escapeHtml(m.url)}" style="font-family:${F};font-size:11px;font-weight:600;color:${S.ink};text-decoration:underline;">Open ${escapeHtml(m.company)} job →</a></p>
              </td>
            </tr>
          </table>
        </td>
      </tr>`;
        })
        .join("");
    return `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 28px;">
    <tr><td>
      ${sectionTitle(`More worth your time · ${matches.length}`)}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="more">
        ${rows}
      </table>
    </td></tr>
  </table>`;
}

function marketSignal(signal: DigestViewModel["marketSignal"]): string {
    if (!signal) return "";
    const tone = signal.marketDemand === "High" ? S.success : S.warn;
    return `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 28px;">
    <tr><td>
      ${sectionTitle("One thing I noticed")}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid ${S.subLine};padding-top:14px;">
        <tr><td>
          <p style="margin:0;font-family:${F};font-size:12.5px;color:${S.body};line-height:1.6;max-width:65ch;"><span style="font-weight:700;color:${S.ink};">${escapeHtml(signal.skill)}</span> appeared in ${signal.frequency}% of matches <span style="color:${S.faint};">(${signal.count} jobs)</span></p>
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:12px 0 0;">
            <tr>
              <td style="padding-right:24px;"><p style="margin:0;font-family:${F};font-size:10px;color:${S.faint};letter-spacing:0.08em;text-transform:uppercase;">You</p><p style="margin:3px 0 0;font-family:${F};font-size:11px;font-weight:600;color:${S.ink};">${escapeHtml(signal.currentLevel)}</p></td>
              <td><p style="margin:0;font-family:${F};font-size:10px;color:${S.faint};letter-spacing:0.08em;text-transform:uppercase;">Demand</p><p style="margin:3px 0 0;font-family:${F};font-size:11px;font-weight:700;color:${tone};">${escapeHtml(signal.marketDemand)}</p></td>
            </tr>
          </table>
        </td></tr>
      </table>
    </td></tr>
  </table>`;
}

function outreachSection(vm: DigestViewModel): string {
    if (!vm.peopleToContact.length) return "";
    const items = vm.peopleToContact
        .slice(0, 4)
        .map((c, i) => {
            // Show how many roles are open, never the title again. The job is
            // already named above, and the referral ask is about the company.
            const roles = `${c.roleCount} open ${c.roleCount === 1 ? "role" : "roles"}`;
            const links = c.peopleSearchUrls
                .slice(0, 3)
                .map(
                    (u) =>
                        `<a href="${escapeHtml(u.url)}" style="font-family:${F};font-size:11px;color:${S.muted};text-decoration:underline;">${escapeHtml(u.title)}</a>`,
                )
                .join(" · ");
            const top =
                i === 0
                    ? `border-top:1px solid ${S.subLine};`
                    : `border-top:1px solid ${S.subLine};`;
            return `<tr><td style="padding:14px 0;${top}">
      <p style="margin:0;font-family:${F};font-size:12px;font-weight:600;color:${S.ink};">${escapeHtml(c.company)}</p>
      <p style="margin:3px 0 8px;font-family:${F};font-size:11px;color:${S.muted};">${roles}</p>
      <p style="margin:0;font-family:${F};font-size:11px;color:${S.faint};">${links}</p>
    </td></tr>`;
        })
        .join("");
    return `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 28px;">
    <tr><td>
      ${sectionTitle("People to reach out to")}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        ${items}
      </table>
    </td></tr>
  </table>`;
}

function yourMoveSection(vm: DigestViewModel): string {
    if (!vm.yourMove.length) return "";
    // Keep only actions that are not about a job. "Apply to X" either
    // restates a posting listed moments earlier, including a score its badge
    // already shows, or points at a role the reader was never shown at all,
    // which is worse than useless. What remains is genuinely new guidance,
    // such as the skill gap.
    const jobUrls = new Set(vm.topMatches.map((m) => m.url));
    const unseen = vm.yourMove.filter((a) => !jobUrls.has(a.url));
    if (!unseen.length) return "";

    const items = unseen
        .slice(0, 3)
        .map((a, i) => {
            return `<tr><td style="padding:14px 0;border-top:1px solid ${S.subLine};">
      <p style="margin:0;font-family:${F};font-size:12px;font-weight:600;color:${S.ink};"><a href="${escapeHtml(a.url)}" style="color:${S.ink};text-decoration:none;">${String(i + 1).padStart(2, "0")}  ${escapeHtml(a.label)}</a></p>
      <p style="margin:3px 0 0;font-family:${F};font-size:11px;color:${S.muted};">${escapeHtml(a.reason)}</p>
    </td></tr>`;
        })
        .join("");
    return `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 28px;">
    <tr><td>
      ${sectionTitle("Your move")}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        ${items}
      </table>
    </td></tr>
  </table>`;
}

function accelSection(vm: DigestViewModel): string {
    if (!vm.acceleratorResearch || !vm.acceleratorResearch.totalCompanies)
        return "";
    const blocks = vm.acceleratorResearch.accelerators
        .slice(0, 2)
        .map((acc) => {
            const rows = acc.companies
                .slice(0, 6)
                .map(
                    (c) => `
      <tr><td style="padding:12px 0;border-top:1px solid ${S.subLine};">
        <p style="margin:0;font-family:${F};font-size:12px;font-weight:600;color:${S.ink};"><a href="${escapeHtml(c.url)}" style="color:${S.ink};text-decoration:none;">${escapeHtml(c.name)}</a></p>
        <p style="margin:3px 0 0;font-family:${F};font-size:10.5px;color:${S.faint};">${escapeHtml((c.techStack || []).slice(0, 3).join(" · ") || "Not specified")}</p>
        <p style="margin:6px 0 0;"><a href="${escapeHtml(c.careersUrl)}" style="font-family:${F};font-size:10.5px;color:${S.muted};text-decoration:underline;">Open ${escapeHtml(c.name)} careers →</a></p>
      </td></tr>`,
                )
                .join("");
            return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 18px;">
      <tr><td style="padding:8px 0 6px;"><p style="margin:0;font-family:${F};font-size:11px;font-weight:600;color:${S.faint};">${escapeHtml(acc.name)} · ${escapeHtml(acc.batch)}</p></td></tr>
      ${rows}
    </table>`;
        })
        .join("");
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 28px;"><tr><td>${sectionTitle(`Accelerators · ${vm.acceleratorResearch.totalCompanies} companies`)}${blocks}</td></tr></table>`;
}

function footer(vm: DigestViewModel): string {
    const unscored = vm.footer.unscoredCount
        ? `<p style="margin:8px 0 0;font-family:${F};font-size:11px;color:${S.faint};">${vm.footer.unscoredCount} more jobs not scored</p>`
        : "";
    return `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 0;">
    <tr><td style="padding:16px 0 0;border-top:1px solid ${S.line};">
      <p style="margin:0;font-family:${F};font-size:11px;color:${S.faint};">JobOps · ${vm.footer.scanned} analyzed · ${vm.footer.filtered} worth your attention</p>
      ${unscored}
      <p style="margin:12px 0 0;font-family:${F};font-size:10px;color:${S.faint};line-height:1.5;max-width:65ch;">You get this because you enabled the daily digest. Preview never marks jobs as seen.</p>
    </td></tr>
  </table>`;
}

export function renderEmail(vm: DigestViewModel): string {
    const sections = [
        greeting(vm),
        stats(vm),
        featured(vm.heroJob, vm),
        moreMatches(vm.moreJobs),
        marketSignal(vm.marketSignal),
        outreachSection(vm),
        yourMoveSection(vm),
        accelSection(vm),
        footer(vm),
    ]
        .filter(Boolean)
        .join("");

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="color-scheme" content="light dark">
  <meta name="supported-color-schemes" content="light dark">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>JobOps · Daily briefing</title>
  <style>
    @media (prefers-color-scheme: dark) {
      body { background:#121214 !important; }
      table[style*="background:${S.bg}"] { background:#121214 !important; }
      td[style*="background:#ffffff"] { background:#1c1c1e !important; border-color:#2c2c2e !important; }
      p[style*="color:#111111"] { color:#f5f5f7 !important; }
      p[style*="color:#2b2b2e"] { color:#d6d6d8 !important; }
      p[style*="color:#6e6e73"], span[style*="color:#6e6e73"] { color:#a1a1a6 !important; }
      td[style*="border-top:1px solid #e8e8ed"], td[style*="border-top:1px solid #f0f0f3"] { border-color:#2c2c2e !important; }
      table[style*="border-top:1px solid #f0f0f3"] { border-color:#2c2c2e !important; }
      td[style*="background:#e8e8ed"] { background:#2c2c2e !important; }
      span[style*="background:#f2f2f5"] { background:#2c2c2e !important; border-color:#3a3a3c !important; color:#a1a1a6 !important; }
      span[style*="background:#fef3c7"] { background:#2d2413 !important; color:#fde68a !important; border-color:#854d0e !important; }
      span[style*="background:#dcfce7"] { background:#132e1f !important; color:#86efac !important; border-color:#166534 !important; }
      span[style*="color:#925400"] { color:#fde68a !important; }
      span[style*="color:#1a7f37"] { color:#86efac !important; }
      span[style*="color:#b42318"] { color:#fca5a5 !important; }
      a[style*="background:#111111"] { background:#f5f5f7 !important; color:#111111 !important; }
    }
    @media only screen and (max-width: 600px) {
      .pad { padding-left:16px !important; padding-right:16px !important; }
      .stats td { display:block !important; width:auto !important; text-align:left !important; padding:10px 0 !important; }
      .stats td[style*="width:1px"] { display:none !important; }
      .hero td { padding:18px 16px !important; }
      .more td { padding:12px 0 !important; }
      .more a { word-break:break-all !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background:${S.bg};">
  <a href="#content" style="display:block;width:0;height:0;overflow:hidden;opacity:0;position:absolute;" aria-hidden="true">Skip to content</a>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${S.bg};">
    <tr><td id="content" style="padding:28px 16px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;margin:0 auto;">
        <tr><td class="pad" style="padding:0 4px;">
          ${sections}
        </td></tr>
      </table>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;margin:16px auto 0;">
        <tr><td style="text-align:center;padding:0 4px;">
          <p style="margin:0;font-family:${F};font-size:10px;color:${S.faint};">JobOps · Built for Nalin · <a href="https://github.com/NalinDalal/JobOps" style="color:${S.faint};text-decoration:underline;">GitHub</a></p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

export function renderText(vm: DigestViewModel): string {
    const L: string[] = [];
    L.push("JOBOPS | Daily briefing");
    L.push(vm.date.long);
    L.push("");
    L.push(
        `${vm.summary.totalScanned} analyzed · ${vm.summary.freshCount} fresh · ${vm.summary.strongMatches} strong · ${vm.summary.worthReviewing} to review`,
    );
    L.push("");
    if (vm.heroJob) {
        const m = vm.heroJob;
        L.push("TODAY'S BEST MATCH");
        L.push(
            `${m.score.overall.toFixed(1)}/5 ${m.verdict.toUpperCase()} | ${m.title} @ ${m.company}`,
        );
        L.push(
            `${m.location} · ${m.posted}${m.compensation ? ` · ${m.compensation}` : ""}`,
        );
        if (m.eligibility && m.eligibility.state !== "pass") {
            L.push(
                m.eligibility.state === "fail"
                    ? "NOT ELIGIBLE"
                    : "Eligibility unconfirmed (posting does not disclose)",
            );
        }
        if (m.matchedSkills.length) L.push(m.matchedSkills.join(" · "));
        if (m.whyMatch.length) L.push(m.whyMatch.join(" · "));
        if (m.redFlags.length) L.push(`Watch: ${m.redFlags.join(" · ")}`);
        L.push(m.url);
        L.push("");
    }
    const rest = vm.moreJobs;
    if (rest.length) {
        L.push(`MORE WORTH YOUR TIME · ${rest.length}`);
        for (const m of rest) {
            L.push("");
            L.push(
                `${m.score.overall.toFixed(1)}/5 ${m.title} @ ${m.company} | ${m.verdict}`,
            );
            L.push(
                `${m.location} · ${m.posted}${m.compensation ? ` · ${m.compensation}` : ""}`,
            );
            if (m.eligibility && m.eligibility.state === "fail")
                L.push("  NOT ELIGIBLE");
            if (m.matchedSkills.length) L.push(m.matchedSkills.join(" · "));
            L.push(m.url);
        }
        L.push("");
    }
    if (vm.marketSignal) {
        const g = vm.marketSignal;
        L.push(
            `ONE THING I NOTICED: ${g.skill} in ${g.frequency}% of matches (${g.count} jobs), ${g.marketDemand} demand`,
        );
        L.push(`You: ${g.currentLevel}`);
        L.push("");
    }
    if (vm.peopleToContact.length) {
        L.push(
            `PEOPLE TO REACH OUT TO · ${vm.peopleToContact.length} companies`,
        );
        for (const c of vm.peopleToContact) {
            L.push(
                `  ${c.company} | ${c.roleCount} open ${c.roleCount === 1 ? "role" : "roles"}`,
            );
            L.push(
                `  ${c.peopleSearchUrls.map((u) => `${u.title}: ${u.url}`).join(" | ")}`,
            );
        }
        L.push("");
    }
    if (vm.yourMove.length) {
        L.push("YOUR MOVE");
        for (const a of vm.yourMove) {
            L.push(`  ${a.label}: ${a.reason}`);
            L.push(`  ${a.url}`);
        }
        L.push("");
    }
    if (vm.acceleratorResearch && vm.acceleratorResearch.totalCompanies) {
        L.push(
            `ACCELERATORS · ${vm.acceleratorResearch.totalCompanies} companies`,
        );
        for (const acc of vm.acceleratorResearch.accelerators) {
            L.push(`  ${acc.name} (${acc.batch})`);
            for (const c of acc.companies.slice(0, 6))
                L.push(
                    `    - ${c.name} | ${(c.techStack || []).slice(0, 3).join(", ") || "N/A"} | ${c.careersUrl}`,
                );
        }
        L.push("");
    }
    L.push(`---`);
    L.push(
        `JobOps · ${vm.footer.scanned} analyzed · ${vm.footer.filtered} surfaced${vm.footer.unscoredCount ? ` · ${vm.footer.unscoredCount} unscored` : ""}`,
    );
    return L.join("\n");
}
