// Did the creator name this deal again? Reads what podcast feeds and
// newsletters say in writing. Pure, so it can be tested on real texts.

export interface FoundDeal { code: string | null; link: string | null; benefit: string | null; brand: string | null }
export interface Item { title: string; url?: string; date: string; text: string }

/**
 * What a text says about a deal:
 *   same      the deal with its terms: an amount of ours is in the same line,
 *             or (a deal without a number, "a free sample pack") most of its words
 *   named     its code or address, without terms ("LMNT: drinklmnt.com/huberman")
 *   changed   its code or address, with other terms than ours ("now 25% off")
 */
export type Mention = "same" | "named" | "changed";

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** "Up to $1,000 off select devices" → ["$1000"]. What tells one offer from another. */
export function amounts(text: string): string[] {
  const found = text.matchAll(/([$£€])\s?(\d[\d,]*(?:\.\d+)?)|(\d+(?:\.\d+)?)\s?(?:%|percent\b)|(\d+|\w+)[- ](?:day|month|week)s?\b/gi);
  const all = [...found].flatMap((m) => {
    if (m[1]) return [m[1] + m[2].replace(/,/g, "").replace(/\.0+$/, "")];
    if (m[3]) return [`${Number(m[3])}%`];
    return /^\d+$/.test(m[4]) ? [m[0].toLowerCase().replace(/[- ]/, " ").replace(/s$/, "")] : [];
  });
  return [...new Set(all)];
}

/** "Up to $350 off the Pod 5" is no longer the offer when the line says "Pod 6". */
function otherModel(benefit: string, line: string) {
  return [...benefit.matchAll(/\b([A-Z][a-z]+) (\d+)\b/g)].some(([, name, n]) => {
    const theirs = [...line.matchAll(new RegExp(`\\b${name} (\\d+)\\b`, "gi"))].map((m) => m[1]);
    return theirs.length > 0 && !theirs.includes(n);
  });
}

/** A shop's own page for a product says nothing about the creator: naming it is no mention of the deal. */
const SHOP_PAGE = /^\/(?:products?|dp|gp|shop|p|item|store)(?:\/|$)/i;

/** The words that give the deal away: an address made for the creator, else the code beside the shop's name. */
function finders(deal: FoundDeal): ((line: string) => boolean)[] {
  const all: ((line: string) => boolean)[] = [];
  const url = deal.link && URL.canParse(deal.link) ? new URL(deal.link) : undefined;
  const host = url?.hostname.replace(/^www\./, "");
  const path = url?.pathname.replace(/\/+$/, "") ?? "";
  if (host && path && !SHOP_PAGE.test(path)) {
    // Whole address only: "roka.com/huberman" is not in "roka.com/hubermanlab". In speech it is "roka.com slash huberman".
    const spoken = path.slice(1).split("/").map(escape).join("(?:/|\\s+slash\\s+)");
    const re = new RegExp(`(?:^|[^a-z0-9-])${escape(host)}(?:/|\\s+slash\\s+)${spoken}(?![a-z0-9-])`, "i");
    all.push((line) => re.test(line));
  }
  if (deal.code) {
    const code = new RegExp(`(?:^|[^a-z0-9])${escape(deal.code)}(?![a-z0-9])`, "i");
    const names = [host, host?.split(".").at(-2), deal.brand?.trim()].filter((n): n is string => Boolean(n && n.length > 2));
    const shop = names.length ? new RegExp(`(?:^|[^a-z0-9])(?:${names.map(escape).join("|")})(?![a-z0-9])`, "i") : undefined;
    if (shop) all.push((line) => code.test(line) && shop.test(line));
  }
  return all;
}

/** Undefined when the text does not name the deal. */
export function mentionIn(text: string, deal: FoundDeal): { says: Mention; line: string } | undefined {
  const find = finders(deal);
  if (!find.length) return;
  const benefit = deal.benefit?.trim();
  const ours = amounts(benefit ?? "");
  const words = [...new Set(benefit?.toLowerCase().match(/[a-z]{4,}/g))];
  let best: { says: Mention; line: string } | undefined;
  for (const line of text.split("\n")) {
    if (!find.some((f) => f(line))) continue;
    // Only the creator's own link, with nothing promised: naming it is all there is.
    if (!benefit) return { says: "same", line };
    if (!ours.length) {
      const said = words.filter((w) => new RegExp(`\\b${w}`, "i").test(line)).length;
      if (words.length && said * 2 >= words.length) return { says: "same", line };
      best ??= { says: "named", line };
      continue;
    }
    const theirs = amounts(line);
    if (ours.some((a) => theirs.includes(a)) && !otherModel(benefit, line)) return { says: "same", line };
    if (theirs.length) best = { says: "changed", line };
    else best ??= { says: "named", line };
  }
  return best;
}

export interface FoundMention { says: Mention; date: string; title: string; url?: string; line: string }

/**
 * The latest mention of each kind, for the database to weigh (deal_check_save).
 * A change of terms that the creator has since gone back on (a Black Friday
 * price, over by now) is not worth telling.
 */
export function latestMentions(items: Item[], deal: FoundDeal): FoundMention[] {
  const latest = new Map<Mention, FoundMention>();
  for (const item of [...items].sort((a, b) => b.date.localeCompare(a.date))) {
    const found = mentionIn(item.text, deal);
    if (!found || latest.has(found.says)) continue;
    latest.set(found.says, { says: found.says, date: item.date, title: item.title, url: item.url, line: found.line.trim().slice(0, 400) });
    if (found.says === "same") break; // whatever is older says nothing more
  }
  return [...latest.values()];
}
