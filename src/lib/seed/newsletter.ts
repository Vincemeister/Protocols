// Reads an exported newsletter file into issues and sections. Pure: it runs in
// the browser on the curation screen (the file never has to fit in one
// request) and in the tests.
//
// The export is one Markdown file per year. Each issue sits under a heading
//   ## Saturday, 10 January 2026, 9:05 AM WITA — 5-Bullet Friday — <title>
// followed by the export's own lines about the email ("- **From:** …"), the
// greeting, the bullets, the sign-off and usually a P.S. Since 2022 a bullet's
// heading is a line between two rules of dashes; before that it is a short
// line ending in a dash. This is the same reading as scripts/seed/newsletter_sections.py,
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

/** The short name a newsletter's issues are filed under: "5bf" for 5-Bullet Friday (as the first run did), else the name as a slug. */
function prefix(name: string) {
  if (/^5-bullet friday$/i.test(name)) return "5bf";
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "newsletter";
}

/** The export's own lines about the email ("- **From:** …"); never part of the newsletter. */
const META = /^- \*\*[^*]+:\*\*/;
/** A line of dashes with nothing else: the export's rule between issues, or a rule of his. */
const DASHES = /^-{3,}$/;
/**
 * Where an issue stops being bullets: the sign-off ("And, as always, please…",
 * "Have a wonderful weekend, all.", "Much love to you and yours,", the name),
 * a P.S., or a run of dashes. These are this newsletter's own closing lines,
 * the same for seven years; another newsletter will need its own.
 */
const CLOSER = /^(And, as always,|Have a (wonderful|great|lovely|fantastic) weekend|Much love to you|Much love,|P\.\s?(P\.\s?)*S\b|-{4,})/;

/** Paragraphs of a block, each on one line. Nothing else is touched: the words and the addresses are his. */
function paragraphs(lines: string[]) {
  return lines.join("\n").trim().split(/\n\s*\n/).map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean);
}

interface Block { heading: string; lines: string[] }

/** Since 2022: a section's heading is the line between two rules of dashes. */
function ruledBlocks(lines: string[]): { intro: string[]; blocks: Block[] } {
  const intro: string[] = [];
  const blocks: Block[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (RULE.test(lines[i]) && i + 2 < lines.length && RULE.test(lines[i + 2]) && lines[i + 1].trim()) {
      blocks.push({ heading: lines[i + 1].trim().replace(/\s+/g, " "), lines: [] });
      i += 2;
    } else {
      (blocks.length ? blocks[blocks.length - 1].lines : intro).push(lines[i]);
    }
  }
  return { intro, blocks };
}

/** Before 2022: a section opens with a short first line ending in a dash, "Book I’m revisiting —", after a blank line. */
function dashedBlocks(lines: string[]): { intro: string[]; blocks: Block[] } {
  const intro: string[] = [];
  const blocks: Block[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const opens = (i === 0 || !lines[i - 1].trim()) && line.length <= 90 && /\S\s*[—–]$/.test(line) && !META.test(line);
    if (opens) blocks.push({ heading: line.replace(/\s*[—–]$/, "").replace(/\s+/g, " "), lines: [] });
    else (blocks.length ? blocks[blocks.length - 1].lines : intro).push(lines[i]);
  }
  return { intro, blocks };
}

/**
 * An issue's sections, in order: what stands before the first bullet (often
 * the week's sponsor), each bullet whole, and what follows the sign-off (the
 * P.S., usually a deal). The sign-off itself is left out. "Introduction" and
 * "P.S." are our labels where he gave none; they are never shown.
 */
function sections(body: string, signature: string): NewsletterSection[] {
  const lines = body.split("\n").filter((line) => !META.test(line.trim()));
  const ruled = ruledBlocks(lines);
  const { intro, blocks } = ruled.blocks.length ? ruled : dashedBlocks(lines);
  if (!blocks.length) return [];
  const out: NewsletterSection[] = [];
  const push = (heading: string, paras: string[], product: boolean) => {
    const text = paras.filter((p) => !DASHES.test(p)).join("\n\n");
    if (text) out.push({ heading, body: text, product });
  };
  // The export made from the emails' HTML marks bold and italics with asterisks; the closing lines are known without them.
  const bare = (p: string) => p.replace(/\*/g, "").trim();
  const closes = (p: string) => CLOSER.test(bare(p)) || bare(p) === signature;
  push("Introduction", paragraphs(intro), false);
  for (const block of blocks) {
    const paras = paragraphs(block.lines);
    const cut = paras.findIndex(closes);
    push(block.heading, cut < 0 ? paras : paras.slice(0, cut), PRODUCT.test(block.heading) && !NOT_PRODUCT.test(block.heading));
    if (cut < 0) continue;
    // After the sign-off: drop its lines, take the dashes off a "---- P.S. ----", keep the rest as one section.
    const after = paras.slice(cut)
      .filter((p) => !(bare(p) === signature || /^(And, as always,|Have a (wonderful|great|lovely|fantastic) weekend|Much love)/.test(bare(p))))
      .map((p) => p.replace(/^-{4,}\s*/, "").replace(/\s*-{4,}$/, "").trim())
      .filter((p) => p && !/^P\.\s?(P\.\s?)*S\.?$/.test(bare(p)));
    push("P.S.", after, false);
  }
  return out;
}

export function readNewsletter(file: string): NewsletterRead {
  const read: { heading: string; name: string; title: string; date: string; published: string; sections: NewsletterSection[] }[] = [];
  const skipped: string[] = [];
  for (const part of file.replace(/\r\n?/g, "\n").split(/^## /m).slice(1)) {
    const end = part.indexOf("\n");
    const heading = (end < 0 ? part : part.slice(0, end)).trim();
    const body = end < 0 ? "" : part.slice(end + 1);
    const [stamp, name, ...rest] = heading.split(/\s+—\s+/);
    const when = arrival(stamp ?? "");
    if (!when || !name) { skipped.push(`${heading.slice(0, 80)}: its date could not be read`); continue; }
    // He signs with his first name; the export's "From" line has it.
    const signature = /^- \*\*From:\*\*\s*([^\s<]+)/m.exec(body)?.[1] ?? "";
    const found = sections(body, signature);
    if (!found.some((s) => s.heading !== "Introduction")) { skipped.push(`${heading.slice(0, 80)}: no sections found`); continue; }
    read.push({ heading, name: name.trim(), title: rest.join(" — ").trim(), date: when.date, published: when.published, sections: found });
  }
  // One newsletter per file: every issue is filed under the name most of them carry, so a
  // "12-Bullet Friday" special sits with the rest. Two issues on one day get "-2", "-3".
  const names = new Map<string, number>();
  for (const issue of read) names.set(issue.name, (names.get(issue.name) ?? 0) + 1);
  const filedAs = prefix([...names.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "");
  const seen = new Map<string, number>();
  const issues = read.map((issue) => {
    const base = `${filedAs}-${issue.date}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return { name: issue.name, title: issue.title, externalId: n === 1 ? base : `${base}-${n}`, published: issue.published, sections: issue.sections };
  });
  return { issues, skipped };
}
