import { withoutLeadingName, withoutLinks } from "@/lib/review-text";

// The words of a shared page: its description, and the lines quoted on its
// share image. A review is only ever cut, never reworded. Pure, so tested.

/**
 * Without a bold label at the start: "**Focal Bathys wireless headphones** (Amazon, B&H). These are…".
 * withoutLeadingName keeps such an opening when it could be a sentence; in one
 * quoted line there is no room for it. Bold words that run on into a sentence stay.
 */
function withoutLabel(review: string): string {
  const bold = /^\s*\*{2,3}[^*\n]+\*{2,3}/.exec(review)?.[0];
  if (!bold) return review;
  const rest = /^(?:\s*\((?:[^()]|\([^()]*\))*\))*\s*\.\s+(?=\S)/.exec(review.slice(bold.length));
  return rest ? review.slice(bold.length + rest[0].length) : review;
}

/** The review as one line of plain words: no addresses, no emphasis marks, no opening that repeats the name. */
export function plainReview(review: string, name: string, brand?: string): string {
  return withoutLinks(withoutLabel(withoutLeadingName(review, name, brand))).replace(/\(\s*\)/g, "").replace(/\s+/g, " ").replace(/\s+([.,;:!?])/g, "$1").trim();
}

/** Up to where the creator starts quoting the publisher ("From the description: …"): a short quote should be their own words. */
const ownWords = (text: string) => {
  const at = text.search(/\bfrom the (?:book |official |publisher['’]s |amazon )?description\b/i);
  return at >= 40 ? text.slice(0, at).trim() : text;
};

/**
 * The lines for the share image. It is set in quotation marks, so the marks
 * inside it become single ones, as print does; no word changes.
 */
export function quoteFor(p: { name: string; brand?: string; review: string }, max: number): string {
  return cut(withoutEmoji(ownWords(plainReview(p.review, p.name, p.brand))), max).replace(/“/g, "‘").replace(/”/g, "’").replace(/"([^"]*)"/g, "‘$1’");
}

/** A book's title without its subtitle, where the full one would crowd the image. */
export const shortName = (name: string) => (name.length > 40 ? name.split(/:\s/)[0] : name);

/** For the drawn image only: each emoji there would be a picture fetched from someone else's server. */
export const withoutEmoji = (text: string) =>
  text.replace(/[\p{Extended_Pictographic}\p{Regional_Indicator}\u{1F3FB}-\u{1F3FF}\u200D\uFE0F]+/gu, (m) => (/[©®™]/.test(m) ? m : "")).replace(/ {2,}/g, " ").trim();

/** Cut to `max` characters: after a sentence when one ends in the second half, else after a word, with "…". */
export function cut(text: string, max: number): string {
  if (text.length <= max) return text;
  const head = text.slice(0, max);
  let end = 0;
  // A sentence ends at . ! or ? followed by a space and a capital, a number or a quotation mark. "e.g. this" does not count.
  for (const m of text.slice(0, max + 3).matchAll(/[.!?]["”’)]?(?=\s+["“‘(]?[\p{Lu}\p{N}])/gu)) {
    const at = m.index + m[0].length;
    if (at <= max && !/\b(?:Dr|Mr|Mrs|Ms|St|vs|No|[A-Z])\.$/.test(text.slice(0, at))) end = at;
  }
  if (end >= max / 2) return text.slice(0, end);
  const word = head.slice(0, max - 1).replace(/\s+\S*$/, "").replace(/[\s,;:–—-]+$/, "");
  return `${word}…`;
}

/** "Books, Kitchen & coffee, Supplements and more" */
export function someNames(names: string[], show = 3): string {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length > show) return `${names.slice(0, show).join(", ")} and more`;
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function profileDescription(p: { name: string; bio?: string; lists: string[]; products: number }): string {
  if (p.bio) return cut(p.bio, 160);
  if (!p.products) return `${p.name}'s lists on Favolist.`;
  return cut(`${count(p.products, "product")} ${p.name} recommends, each in their own words: ${someNames(p.lists)}.`, 160);
}

export function listDescription(l: { name: string; intro?: string; owner: string; products: string[] }): string {
  if (l.intro) return cut(l.intro, 160);
  if (!l.products.length) return `${l.name}, a list by ${l.owner}.`;
  return cut(`${count(l.products.length, "product")} ${l.owner} recommends, each in their own words: ${someNames(l.products)}.`, 160);
}

export function protocolDescription(p: { name: string; intro?: string; owner: string; steps: string[] }): string {
  return cut(`${p.name}, step by step, as ${p.owner} does it: ${someNames(p.steps)}.`, 160);
}

export const productDescription = (p: { name: string; brand?: string; review: string }) => cut(ownWords(plainReview(p.review, p.name, p.brand)), 160);
