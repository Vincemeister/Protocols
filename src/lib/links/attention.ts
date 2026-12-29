import { shortDate } from "@/lib/format";

// Which product links need a person. Pure.

/**
 *   open    the page is there
 *   gone    there is no such page, or no such site
 *   home    the shop sends its visitor to its front page: what many do with a product they no longer sell
 *   unread  we were turned away, or it was too slow: that says nothing about the link
 */
export type LinkState = "open" | "gone" | "home" | "unread";

export interface LinkRow { product_id: string; display_name: string; name: string; address: string; link: string; state: LinkState; gone_since: string | null; checked_at: string }
export interface CheckedLink { id: string; creator: string; product: string; href: string; link: string; site: string; problem: "gone" | "home"; since: string }
export interface LinksView { attention: CheckedLink[]; unsure: number; unread: number; fine: number; lastRun?: string }

const pathOf = (url: string) => { try { return new URL(url).pathname.replace(/\/+$/, ""); } catch { return ""; } };
/** "/", "/en", "/en-us", "/index.html": where a shop begins. */
const isFront = (path: string) => /^(\/[a-z]{2}([-_][a-z]{2})?)?(\/(index|home)(\.\w+)?)?$/i.test(path);

/** A product's address that ends at a front page. An address that was a front page to begin with has not been sent anywhere. */
export const sentHome = (asked: string, landed: string) => !isFront(pathOf(asked)) && isFront(pathOf(landed));

const DAY = 86_400_000;

export function sortLinks(rows: LinkRow[]): LinksView {
  const view: LinksView = { attention: [], unsure: 0, unread: 0, fine: 0 };
  for (const r of rows) {
    // Gone means gone in two visits at least five days apart: a shop may be down for an hour.
    const twice = r.gone_since && new Date(r.checked_at).getTime() - new Date(r.gone_since).getTime() >= 5 * DAY;
    if ((r.state === "gone" || r.state === "home") && twice) {
      view.attention.push({ id: r.product_id, creator: r.display_name, product: r.name, href: r.address, link: r.link, site: new URL(r.link).hostname.replace(/^www\./, ""), problem: r.state, since: shortDate(r.gone_since!) });
    } else if (r.state === "gone" || r.state === "home") view.unsure++;
    else if (r.state === "unread") view.unread++;
    else view.fine++;
  }
  const last = rows.map((r) => r.checked_at).sort().at(-1);
  return last ? { ...view, lastRun: shortDate(last) } : view;
}
