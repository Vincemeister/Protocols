import { dealOf, dealState } from "@/lib/data/deal";
import { shortDate } from "@/lib/format";

// Which deals need a person, and why. Pure.

export interface DealRow {
  product_id: string; display_name: string; name: string; address: string; code: string | null; link: string | null; benefit: string | null;
  status: string; last_seen_at: string; ends_on: string | null; limited: boolean; link_gone_at: string | null; checked_at: string | null;
  result: {
    link?: "open" | "gone" | "unread"; http?: number; offer?: boolean; gone_since?: string;
    changed?: { date: string; title?: string; url?: string; line?: string };
  } | null;
}

/** hidden: the link was gone twice. gone: once so far. changed: the creator now gives other terms. noOffer: its page does not show it. */
export type DealProblem = "hidden" | "gone" | "changed" | "noOffer";

export interface CheckedDeal {
  id: string; creator: string; product: string; href: string;
  /** "20% off with HUBERMAN" */
  terms: string; benefit: string; link?: string; seen: string; problem?: DealProblem;
  /** What the creator says now, and where. */
  said?: { line: string; date: string; url?: string };
}
export interface DealsView { attention: CheckedDeal[]; unread: CheckedDeal[]; fine: number; waiting: number; lastRun?: string; unreadFeeds: string[] }

export function sortDeals(rows: DealRow[], now: Date): Omit<DealsView, "lastRun" | "unreadFeeds"> {
  const view = { attention: [] as CheckedDeal[], unread: [] as CheckedDeal[], fine: 0, waiting: 0 };
  for (const r of rows) {
    // A deal that is over is nobody's work, unless the creator has a new one or only its link took it down.
    const shown = dealState({ ...r, link_gone_at: null }, now);
    const changed = r.result?.changed;
    if (!shown && !changed) continue;
    const problem: DealProblem | undefined =
      shown && r.link_gone_at ? "hidden"
      : changed ? "changed"
      : r.result?.gone_since ? "gone"
      : r.result?.link === "open" && r.result.offer === false ? "noOffer"
      : undefined;
    const deal = dealOf({ code: r.code, link: r.link, benefit_text: r.benefit });
    const how = deal?.code ? `with ${deal.code}` : deal?.link ? `at ${deal.link.address}` : "";
    const row: CheckedDeal = {
      id: r.product_id, creator: r.display_name, product: r.name, href: r.address, benefit: r.benefit ?? "",
      terms: [r.benefit, how].filter(Boolean).join(" ") || "A link without terms", link: r.link ?? undefined, seen: shortDate(r.last_seen_at), problem,
      said: problem === "changed" && changed ? { line: changed.line ?? "", date: shortDate(changed.date), url: changed.url } : undefined,
    };
    if (problem) view.attention.push(row);
    else if (r.link && !r.checked_at) view.waiting++;
    else if (r.result?.link === "unread") view.unread.push(row);
    else view.fine++;
  }
  const order: DealProblem[] = ["changed", "hidden", "gone", "noOffer"];
  view.attention.sort((a, b) => order.indexOf(a.problem!) - order.indexOf(b.problem!));
  return view;
}
