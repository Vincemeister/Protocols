// Reads an exported newsletter file into issues and sections. Pure: it runs in
// the browser on the curation screen (the file never has to fit in one
// request) and in the tests.
//
// The export is one Markdown file per year. Each issue sits under a heading
//   ## Saturday, 10 January 2026, 9:05 AM WITA — 5-Bullet Friday — <title>
// and each of its sections has its heading on a line between two rules of
// dashes. This is the same reading as scripts/seed/newsletter_sections.py,
// which the first run used, with two differences: a section is kept whole
// (every paragraph, where the script printed only the first), and a link's
// address stays where the export shows it, in brackets after its words, so a
// review can show the creator's own links (src/lib/review-text.ts).

export interface NewsletterSection {
  heading: string;
  /** Every paragraph of the section, a blank line between them, each link's address kept in brackets after its words. */
  body: string;
  /** A guess from the heading: something he uses, owns or is reading. A cue for the extraction, nothing more. */
  product: boolean;
}
export interface NewsletterIssue {
  /** The newsletter's name, from the heading: "5-Bullet Friday". */
  name: string;
  title: string;
  /** Stable per issue, so a second read replaces the first: "5bf-2026-01-10". */
  externalId: string;
  /** When it arrived, as a UTC timestamp. */
  published: string;
  sections: NewsletterSection[];
}
export interface NewsletterRead { issues: NewsletterIssue[]; /** Issue headings that could not be read, with why. */ skipped: string[] }

const RULE = /^-{5,}\s*$/;
const PRODUCT = /using|purchase|gadget|tool|app\b|supplement|gear|wearing|drinking|eating|product|tech|device|favorite|i use|book|audiobook|game|software|bought|trying|testing|snack|coffee|kitchen|travel|gift/i;
const NOT_PRODUCT = /^P\.?P?\.?S|quote|pondering|article|watching|documentary|podcast episode|profile|poem|video|blog post|series|celebrating|passage|song|track|album|listening to$|what i.m reading$/i;
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
// Hours ahead of UTC for the time zones an export may be stamped with.
const ZONES: Record<string, number> = { WITA: 8, WIB: 7, WIT: 9, UTC: 0, GMT: 0 };
const pad = (n: number) => String(n).padStart(2, "0");

/** "Saturday, 10 January 2026, 9:05 AM WITA" → when that was in UTC, and the local date. */
function arrival(stamp: string) {
  const m = /^\w+, (\d{1,2}) (\w+) (\d{4}), (\d{1,2}):(\d{2}) (AM|PM) ([A-Z]{3,4})\b/.exec(stamp);
  if (!m) return null;
  const month = MONTHS.indexOf(m[2].toLowerCase());
  const ahead = ZONES[m[7]];
  if (month < 0 || ahead === undefined) return null;
  const day = Number(m[1]), year = Number(m[3]);
  const hour = (Number(m[4]) % 12) + (m[6] === "PM" ? 12 : 0);
  return {
    published: new Date(Date.UTC(year, month, day, hour - ahead, Number(m[5]))).toISOString(),
    date: `${year}-${pad(month + 1)}-${pad(day)}`,
  };
}

/** The short name issues are filed under: "5bf" for 5-Bullet Friday (as the first run did), else the name as a slug. */
function prefix(name: string) {
  if (/^5-bullet friday$/i.test(name)) return "5bf";
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "newsletter";
}

/** One paragraph on one line; paragraphs kept apart. Nothing else is touched: the words and the addresses are his. */
function clean(text: string) {
  return text.trim().split(/\n\s*\n/)
    .map((paragraph) => paragraph.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n\n");
}

/** An issue's sections: a heading is the line between two rules; what comes before the first one is the greeting. */
function sections(body: string): NewsletterSection[] {
  const lines = body.split("\n");
  const found: { heading: string; lines: string[] }[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (RULE.test(lines[i]) && i + 2 < lines.length && RULE.test(lines[i + 2]) && lines[i + 1].trim()) {
      found.push({ heading: lines[i + 1].trim().replace(/\s+/g, " "), lines: [] });
      i += 2;
    } else if (found.length) {
      found[found.length - 1].lines.push(lines[i]);
    }
  }
  return found
    .map((s) => ({ heading: s.heading, body: clean(s.lines.join("\n")), product: PRODUCT.test(s.heading) && !NOT_PRODUCT.test(s.heading) }))
    .filter((s) => s.body);
}

export function readNewsletter(file: string): NewsletterRead {
  const issues: NewsletterIssue[] = [];
  const skipped: string[] = [];
  for (const part of file.replace(/\r\n?/g, "\n").split(/^## /m).slice(1)) {
    const end = part.indexOf("\n");
    const heading = (end < 0 ? part : part.slice(0, end)).trim();
    const [stamp, name, ...rest] = heading.split(/\s+—\s+/);
    const when = arrival(stamp ?? "");
    if (!when || !name) { skipped.push(`${heading.slice(0, 80)}: its date could not be read`); continue; }
    const found = sections(end < 0 ? "" : part.slice(end + 1));
    if (!found.length) { skipped.push(`${heading.slice(0, 80)}: no sections found`); continue; }
    issues.push({ name: name.trim(), title: rest.join(" — ").trim(), externalId: `${prefix(name.trim())}-${when.date}`, published: when.published, sections: found });
  }
  return { issues, skipped };
}
