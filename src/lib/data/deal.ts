import type { CodeRow } from "./dataset";

// What a row of `referral_codes` is to a visitor. Pure, so it can be tested.

export interface Deal {
  /** What to type at the checkout. */
  code?: string;
  /** A deal that comes with an address instead of a code ("eightsleep.com/huberman"): where it leads, and how it reads. */
  link?: { href: string; address: string };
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
