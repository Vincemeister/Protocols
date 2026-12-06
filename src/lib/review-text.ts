// Links in a review. A review is plain text; a web address in it is shown as
// a link on the product page, exactly as written: nothing is added to the
// address, nothing taken off, nothing rewritten. If the creator's link carries
// their own referral tag, it stays theirs (Vini, 6 Dec 2026: "if there's a
// referral, I want the creator to benefit, and not claim anything").
//
// Two shapes are read:
//   words (https://example.com/page)   how a newsletter's plain text shows a link
//   https://example.com/page           an address typed or pasted on its own
// Pure, so the product page, the cards and the tests share it.

/** An address may hold one level of brackets, as some real ones do: /wiki/Rib_(tool). */
const ADDRESS = String.raw`https?:\/\/(?:[^()\s]|\([^()\s]*\))`;
// 1: an address in brackets, with the space before it. 2: an address on its own.
const LINK = new RegExp(String.raw`\s*\((${ADDRESS}*)\)|(${ADDRESS}+)`, "g");

export type ReviewPart = { text: string } | { url: string; label: string; bracketed: boolean };

/** What stands for an address on the page: its site, without "www.". The whole address is where the link goes. */
function label(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

/** A paragraph of a review as text and links, in order. */
export function reviewParts(text: string): ReviewPart[] {
  const parts: ReviewPart[] = [];
  let at = 0;
  const push = (s: string) => { if (s) parts.push({ text: s }); };
  for (const m of text.matchAll(LINK)) {
    const start = m.index ?? 0;
    // An address on its own ends before the sentence's own full stop or comma.
    const trail = m[2] ? (/[.,;:!?'"’”]+$/.exec(m[2])?.[0] ?? "") : "";
    const url = m[1] ?? m[2].slice(0, m[2].length - trail.length);
    const name = label(url);
    if (!name) continue; // not an address after all: it stays text
    push(text.slice(at, start));
    parts.push({ url, label: name, bracketed: m[1] !== undefined });
    at = start + m[0].length - trail.length;
  }
  push(text.slice(at));
  return parts;
}

/**
 * A review without its addresses, for where a link cannot be one: a card (the
 * whole card is already a link), a page description. An address in brackets
 * goes with its brackets; one on its own leaves its site's name.
 */
export function withoutLinks(text: string): string {
  return text.split("\n").map((line) => reviewParts(line).map((p) => ("text" in p ? p.text : p.bracketed ? "" : p.label)).join("")).join("\n");
}
