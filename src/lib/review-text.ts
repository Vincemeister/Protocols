// Links in a review. A review is plain text; a web address in it is shown as
// a link on the product page, exactly as written: nothing is added to the
// address, nothing taken off, nothing rewritten. If the creator's link carries
// their own referral tag, it stays theirs (Vini, 6 Dec 2026: "if there's a
// referral, I want the creator to benefit, and not claim anything").
//
// Three shapes are read:
//   words (https://example.com/page)   how a newsletter's plain text shows a link
//   [words](https://example.com/page)  a web page's link, where the source says which words it is on (protocols)
//   https://example.com/page           an address typed or pasted on its own
//
// Emphasis. A newsletter stored from its emails' HTML (scripts/seed/mbox_to_export.py)
// keeps the creator's own bold and italics as asterisks: **bold**, *italics*,
// ***both***. The product page shows them as such; cards and descriptions
// show the words alone. An asterisk that is not one of a pair around words
// (a footnote's "*") stays an asterisk.
// Pure, so the product page, the cards and the tests share it.

/** An address may hold one level of brackets, as some real ones do: /wiki/Rib_(tool). */
const ADDRESS = String.raw`https?:\/\/(?:[^()\s]|\([^()\s]*\))`;
// 1 and 2: the words of a link and its address. 3: an address in brackets, with the space before it. 4: an address on its own.
const LINK = new RegExp(String.raw`\[([^\[\]\n]+)\]\((${ADDRESS}*)\)|\s*\((${ADDRESS}*)\)|(${ADDRESS}+)`, "g");

export type ReviewPart = { text: string; bold?: boolean; italic?: boolean } | { url: string; label: string; bracketed: boolean };

// One to three asterisks, words that neither start nor end with a space, the same asterisks again.
const EMPHASIS = /(?<!\*)(\*{1,3})(?=[^\s*])([^*\n]*?[^\s*])\1(?!\*)/g;

/** A stretch of text as plain and emphasised runs, in order. */
function emphasised(text: string): ReviewPart[] {
  const parts: ReviewPart[] = [];
  let at = 0;
  for (const m of text.matchAll(EMPHASIS)) {
    const start = m.index ?? 0;
    if (start > at) parts.push({ text: text.slice(at, start) });
    parts.push({ text: m[2], bold: m[1].length >= 2 || undefined, italic: m[1].length !== 2 || undefined });
    at = start + m[0].length;
  }
  if (at < text.length) parts.push({ text: text.slice(at) });
  return parts;
}

/** Text without its emphasis marks: the words alone. */
export function withoutEmphasis(text: string): string {
  return text.replace(EMPHASIS, "$2");
}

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
  const push = (s: string) => { if (s) parts.push(...emphasised(s)); };
  for (const m of text.matchAll(LINK)) {
    const start = m.index ?? 0;
    const [, words, linked, bracketed, alone] = m;
    if (words) {
      push(text.slice(at, start));
      parts.push({ url: linked, label: words, bracketed: false });
      at = start + m[0].length;
      continue;
    }
    // An address on its own ends before the sentence's own full stop or comma.
    const trail = alone ? (/[.,;:!?'"’”]+$/.exec(alone)?.[0] ?? "") : "";
    const url = bracketed ?? alone.slice(0, alone.length - trail.length);
    const name = label(url);
    if (!name) continue; // not an address after all: it stays text
    push(text.slice(at, start));
    parts.push({ url, label: name, bracketed: bracketed !== undefined });
    at = start + m[0].length - trail.length;
  }
  push(text.slice(at));
  return parts;
}

/**
 * A review without its addresses, for where a link cannot be one: a card (the
 * whole card is already a link), a page description. An address in brackets
 * goes with its brackets; one on its own leaves its site's name. Emphasis
 * marks go too: a card shows the words alone.
 */
export function withoutLinks(text: string): string {
  return text.split("\n").map((line) => reviewParts(line).map((p) => ("text" in p ? p.text : p.bracketed ? "" : p.label)).join("")).join("\n");
}

/** Words that may be lower-case inside a name: "Wall Mount Charger for Philips Sonicare", "The Art of Memoir by Mary Karr". */
const SMALL = new Set(["a", "an", "and", "by", "for", "from", "in", "of", "on", "or", "the", "to", "with", "vs"]);
const wordsOf = (t: string) => t.toLowerCase().replace(/[’']s\b/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ").filter(Boolean);

/**
 * A review without a leading repeat of the product's own name. A newsletter
 * bullet opens with the product as a label, "Brodo Bone Broth. Broth is one
 * of…", and on a page whose title already is that name the label reads as a
 * stutter (Vini, 6 Dec 2026). Shown text only: the stored review keeps every
 * word. The opening is dropped only when it is a label and not a sentence
 * (names are capitalised, sentences are not) and when it names this product.
 */
export function withoutLeadingName(review: string, name: string, brand?: string): string {
  // The first full stop that ends something (the dots inside an address do not), with the emphasis that may close on it.
  // Nor does the dot of an initial: "A Wizard of Earthsea by Ursula K. Le Guin." is one label.
  const stop = /(?<!(?:^|[\s.])\p{Lu})\.(\**)(\s|$)/u.exec(review);
  if (!stop) return review;
  const end = stop.index;
  const rest = review.slice(end + 1 + stop[1].length).trimStart();
  const label = withoutLinks(review.slice(0, end)).replace(/\*/g, "").trim();
  if (!rest || !label || label.length > 160) return review;
  // A label: every word capitalised (or a number, or a small joining word), give or take two.
  const plain = label.split(/\s+/).map((w) => w.replace(/^[^\p{L}\p{N}]+/u, "")).filter(Boolean);
  const lower = plain.filter((w) => /^\p{Ll}/u.test(w) && !SMALL.has(w.toLowerCase().replace(/[^\p{L}]+$/u, ""))).length;
  if (lower > 2) return review;
  // About this product: the name (up to a subtitle or a bracket) is in the label, or the label is nothing but name and brand.
  const inLabel = new Set(wordsOf(label));
  const core = wordsOf(name.split(/[:(]/)[0]);
  const known = new Set([...wordsOf(name), ...wordsOf(brand ?? ""), ...SMALL]);
  const names = core.length > 0 && core.every((w) => inLabel.has(w));
  const onlyNames = [...inLabel].every((w) => known.has(w));
  return names || onlyNames ? rest : review;
}

/**
 * A review as a card shows it: its opening, without addresses or the
 * product's name in front. A card has room for three lines (about 250
 * letters), so the rest of a long review is not sent with it: with two hundred
 * cards on a page that was most of its weight. CSS still does the visible cut.
 */
export function cardText(review: string, name: string, brand?: string, most = 420): string {
  const text = withoutLinks(withoutLeadingName(review, name, brand));
  if (text.length <= most) return text;
  const cut = text.slice(0, most);
  return `${cut.slice(0, cut.lastIndexOf(" ") > most / 2 ? cut.lastIndexOf(" ") : most)}…`;
}
