import type { CodeRow } from "./dataset";

// What a row of `referral_codes` is to a visitor. Pure, so it can be tested.

export interface Deal {
  /** What to type at the checkout. */
  code?: string;
  /** A deal that comes with an address instead of a code ("eightsleep.com/huberman"): where it leads, and how it reads. */
  link?: { href: string; address: string };
}

const DAY = 86_400_000;

/**
 * How a deal is shown today: as it is, muted because its creator has not
 * mentioned it for long, or not at all. An ongoing deal stays for half a year
 * after its last mention and is muted for another half; one said to be for a
 * limited time goes after six weeks; one with an end date goes when that day
 * is over everywhere. Worked out here, from the dates, so that a deal
 * disappears by itself. The database's private.deal_status()
 * (20261227200000_deal_windows.sql) is the same rule: change both. What the
 * weekly check thinks of the deal's link (`link_gone_at`) is not asked here: a
 * shop can answer "not found" and still open for a person, so a deal goes only
 * when an admin has tried it and takes it down.
 */
export function dealState(row: Pick<CodeRow, "status" | "last_seen_at" | "ends_on" | "limited">, now: Date): "active" | "stale" | undefined {
  if (row.status === "retired") return;
  if (row.ends_on && now.getTime() >= Date.parse(row.ends_on) + 1.5 * DAY) return;
  // Typed in by its creator: it stays until they take it down.
  if (!row.last_seen_at) return row.status === "active" || row.status === "stale" ? row.status : undefined;
  if (row.ends_on) return "active";
  const days = (now.getTime() - Date.parse(row.last_seen_at)) / DAY;
  if (row.limited) return days <= 42 ? "active" : undefined;
  return days <= 183 ? "active" : days <= 365 ? "stale" : undefined;
}

/** A web address as a person would say it: without "https://www.", the tracking after "?" or a closing slash. */
function spoken(href: string): string | undefined {
  if (!URL.canParse(href)) return;
  const { protocol, hostname, pathname } = new URL(href);
  if (protocol !== "https:" && protocol !== "http:") return;
  return hostname.replace(/^www\./, "") + pathname.replace(/\/$/, "");
}

/**
 * A code, or a link with its terms. A link without terms is only the
 * creator's own link: "Go to product" follows it, but there is no deal to name.
 */
export function dealOf(row: Pick<CodeRow, "code" | "link" | "benefit_text">): Deal | undefined {
  if (row.code) return { code: row.code };
  if (!row.link || !row.benefit_text) return;
  const address = spoken(row.link);
  return address ? { link: { href: row.link, address } } : undefined;
}

/** Saved with a code its creator types in: from then on it is theirs, not one we found in a source, and nothing ages it. */
export const TYPED_IN = { last_seen_at: null, ends_on: null, limited: false, link_gone_at: null, check_result: null };
