// Reads a file of transcripts (videos, podcast episodes) into sources and
// sections. Pure, like the newsletter reader beside it: it runs in the browser
// on the curation screen and in the tests.
//
// One Markdown file holds as many transcripts as you like, each under a heading:
//
//   ## 14 March 2026 — MKBHD — Reviewing everything on my desk
//
//   - **Link:** https://www.youtube.com/watch?v=…
//   - **Kind:** podcast                  (optional; "web" when left out)
//   - **Chapter:** 3:26 Recovery         (optional, one line per chapter)
//
//   0:00
//   the transcript, pasted as copied from YouTube's "Show transcript" …
//
// Timestamps on lines of their own and the panel's own labels are dropped;
// the words are never touched. A transcript without timestamps keeps its
// paragraphs, so a conversation can be written one speaker's turn to a
// paragraph ("**Lex Fridman** (00:12:34): words…"). Chapters, when given,
// become the sections: as "Chapter" lines above, or, where the transcript
// itself is divided, as "### 12:34 Title" lines inside it (one or the other).
import type { NewsletterSection } from "./newsletter";

export interface Transcript {
  show: string;
  /** The video's or episode's title: what a review's source line names. */
  title: string;
  url: string | null;
  kind: "web" | "podcast";
  /** Stable per recording: "mkbhd-2026-03-14-reviewing-everything-on-my-desk". */
  externalId: string;
  published: string;
  sections: NewsletterSection[];
}
export interface TranscriptRead { transcripts: Transcript[]; /** Headings that could not be read, with why. */ skipped: string[] }

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const HEADING = /^## \d{1,2} \w+ \d{4}\s+—\s/m;
const FIELD = /^- \*\*(Link|Kind|Chapter):\*\*\s*(.+)$/i;
/** "3:26" or "1:03:26", alone on its line. */
const STAMP = /^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})$/;
/** What the transcript panel reads out beside a timestamp: "3 minutes, 26 seconds". */
const SPOKEN = /^(?:\d+ (?:hours?|minutes?|seconds?)(?:, )?)+$/;
/** The panel's own words, and captions for sounds: nobody said them. */
const LABEL = /^(?:Transcript|Search in video|Search transcript|Sync to video time|English(?: \([^)]*\))?|\[(?:Music|Applause|Laughter)\])$/i;

const pad = (n: number) => String(n).padStart(2, "0");
const slug = (text: string) => text.toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function seconds(stamp: string) {
  const m = STAMP.exec(stamp);
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
}

/** "14 March 2026" → "2026-03-14", or null when it is no date. */
function isoDate(text: string) {
  const m = /^(\d{1,2}) (\w+) (\d{4})$/.exec(text.trim());
  const month = m ? MONTHS.indexOf(m[2].toLowerCase()) : -1;
  if (!m || month < 0) return null;
  const date = new Date(Date.UTC(Number(m[3]), month, Number(m[1])));
  return date.getUTCDate() === Number(m[1]) ? `${m[3]}-${pad(month + 1)}-${pad(Number(m[1]))}` : null;
}

interface Chapter { at: number; title: string }

/** A transcript divided by its own "### " lines: each part is read by itself, and keeps its heading. */
function sections(lines: string[], chapters: Chapter[]): NewsletterSection[] {
  const parts: { heading: string | null; lines: string[] }[] = [{ heading: null, lines: [] }];
  for (const line of lines) {
    const heading = /^###\s+(\S.*)$/.exec(line.trim());
    if (heading) parts.push({ heading: heading[1].trim(), lines: [] });
    else parts[parts.length - 1].lines.push(line);
  }
  if (parts.length === 1) return read(lines, chapters);
  return parts.flatMap((p) => read(p.lines, []).map((s) => ({ ...s, heading: p.heading ?? "Introduction" })));
}

function read(lines: string[], chapters: Chapter[]): NewsletterSection[] {
  const clean = lines.map((line) => line.trim());
  // Never timed: the paragraphs are the transcript's own.
  if (!clean.some((line) => STAMP.test(line))) {
    const body = clean.join("\n").split(/\n\s*\n/).map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n\n");
    return body ? [{ heading: "Transcript", body, product: false }] : [];
  }
  const parts = [{ at: 0, title: "Transcript" }, ...chapters].map((c) => ({ ...c, words: [] as string[] }));
  let now = 0;
  clean.forEach((line, i) => {
    const stamp = seconds(line);
    if (stamp !== null) { now = stamp; return; }
    if (!line || SPOKEN.test(line) || LABEL.test(line)) return;
    // With chapters, the panel shows each one's title on a line of its own, right before its first timestamp.
    const next = seconds(clean.slice(i + 1).find(Boolean) ?? "");
    if (next !== null && chapters.some((c) => c.title === line && Math.abs(c.at - next) <= 10)) return;
    let part = parts[0];
    for (const p of parts) if (p.at <= now) part = p;
    part.words.push(line);
  });
  return parts
    .map((p) => ({ heading: p.title, body: p.words.join(" ").replace(/\s+/g, " ").trim(), product: false }))
    .filter((s) => s.body);
}

/** Is this file transcripts, or a newsletter export? Told by its headings: an export's carry a weekday and a time. */
export const isTranscripts = (file: string) => HEADING.test(file);

export function readTranscripts(file: string): TranscriptRead {
  const transcripts: Transcript[] = [];
  const skipped: string[] = [];
  const seen = new Set<string>();
  for (const block of file.replace(/\r\n?/g, "\n").split(/^## /m).slice(1)) {
    const [heading, ...lines] = block.split("\n");
    const [stamp, show, ...rest] = heading.trim().split(/\s+—\s+/);
    const name = heading.trim().slice(0, 80);
    const date = isoDate(stamp ?? "");
    const title = rest.join(" — ").trim();
    if (!date || !show || !title) { skipped.push(`${name}: the heading needs a date, a show and a title`); continue; }

    let url: string | null = null;
    let kind: Transcript["kind"] = "web";
    const chapters: Chapter[] = [];
    const said: string[] = [];
    for (const line of lines) {
      // Fields only stand above the transcript; the same shape further down is somebody's words.
      const field = said.some((l) => l.trim()) ? null : FIELD.exec(line.trim());
      if (!field) { said.push(line); continue; }
      const value = field[2].trim();
      if (/^link$/i.test(field[1])) url = /^https:\/\/\S+$/.test(value) ? value : null;
      else if (/^kind$/i.test(field[1])) kind = /^podcast$/i.test(value) ? "podcast" : "web";
      else {
        const [at, ...words] = value.split(/\s+/);
        const from = seconds(at);
        if (from !== null && words.length) chapters.push({ at: from, title: words.join(" ") });
      }
    }
    const found = sections(said, chapters.sort((a, b) => a.at - b.at));
    if (!found.length) { skipped.push(`${name}: no transcript under it yet`); continue; }

    const base = `${slug(show)}-${date}-${slug(title)}`.slice(0, 76).replace(/-$/, "");
    let externalId = base;
    for (let n = 2; seen.has(externalId); n++) externalId = `${base}-${n}`;
    seen.add(externalId);
    transcripts.push({ show, title, url, kind, externalId, published: `${date}T12:00:00.000Z`, sections: found });
  }
  return { transcripts, skipped };
}
