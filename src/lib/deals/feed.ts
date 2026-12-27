import type { Item } from "./mentions";

// A podcast feed's episodes with their show notes as lines of text. Pure.

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", ndash: "–", mdash: "—", hellip: "…" };
const decode = (s: string) => s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (whole, dec, hex, name) => {
  if (name) return ENTITIES[name.toLowerCase()] ?? whole;
  const point = dec ? Number(dec) : parseInt(hex, 16);
  return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : " ";
});

/** Show notes as text: a paragraph, list item or line break is a line, and a link's address stands behind its words. */
export function notesToText(html: string): string {
  return decode(
    html
      .replace(/<a\b[^>]*?href\s*=\s*["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, words) => (words.includes(href) ? words : `${words} (${href})`))
      .replace(/<\/?(?:p|li|ul|ol|div|br|h[1-6]|tr)\b[^>]*>/gi, "\n")
      .replace(/<[^>]*>/g, ""),
  ).replace(/[^\S\n]+/g, " ").replace(/ ?\n[ \n]*/g, "\n").trim();
}

const inner = (item: string, tag: string) => {
  const found = item.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i"))?.[1];
  if (found === undefined) return;
  const cdata = found.match(/<!\[CDATA\[([\s\S]*?)\]\]>/)?.[1];
  return cdata ?? decode(found);
};

/**
 * The episodes after `since`, newest first as feeds list them. The file may be
 * cut short (a feed holds every episode ever, up to 30 MB, and we only want
 * the latest): a last, unfinished episode is left out.
 */
export function readFeed(xml: string, since: Date, now: Date): Item[] {
  const items: Item[] = [];
  for (const [, item] of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
    const at = new Date(inner(item, "pubDate") ?? "");
    // An episode announced for next week says nothing yet.
    if (Number.isNaN(at.getTime()) || at < since || at > now) continue;
    const notes = [inner(item, "content:encoded"), inner(item, "description")].filter(Boolean).sort((a, b) => b!.length - a!.length)[0] ?? "";
    const link = inner(item, "link")?.trim();
    items.push({
      title: decode(inner(item, "title") ?? "").trim().slice(0, 300), url: link && /^https?:\/\//.test(link) ? link : undefined,
      date: at.toISOString(), text: notesToText(notes).slice(0, 40_000),
    });
  }
  return items;
}
