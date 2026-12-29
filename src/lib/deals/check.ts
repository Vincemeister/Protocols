import "server-only";
import { FetchError, safeFetch } from "@/lib/scrape/safe-fetch";
import { readFeed } from "./feed";
import { readDealPage, type LinkFinding } from "./link";
import { latestMentions, type FoundDeal, type Item } from "./mentions";

// One batch of the weekly deal check (supabase/migrations/20261227210000_deal_checks.sql):
// reads what the database hands out and answers what was found.

export interface Work {
  feeds: { profile: string; url: string | null; since: string; deals: (FoundDeal & { product: string })[]; newsletters: { title: string; url: string | null; date: string; text: string }[] }[];
  links: { product: string; link: string; code: string | null; benefit: string | null }[];
}

const TIMEOUT = 8_000;
// Feeds list the newest episode first and hold every one ever (Tim Ferriss's is 30 MB); a year of the longest fits in this.
const FEED_BYTES = 8_000_000;
const PAGE_BYTES = 2_000_000;
/** Shops opened at the same time. */
const AT_ONCE = 6;

async function episodes(url: string, since: Date): Promise<Item[]> {
  const res = await safeFetch(url, { signal: AbortSignal.timeout(20_000), maxBytes: FEED_BYTES, accept: "application/rss+xml, application/xml;q=0.9, */*;q=0.5", cut: true });
  if (res.status !== 200) throw new Error(`The feed answered ${res.status}.`);
  const xml = new TextDecoder().decode(res.body);
  if (!/<(?:rss|channel)\b/i.test(xml)) throw new Error("That address is no feed.");
  return readFeed(xml, since, new Date());
}

async function readCreator(feed: Work["feeds"][number]) {
  let problem: string | undefined;
  const items: Item[] = feed.newsletters.map((n) => ({ title: n.title, url: n.url ?? undefined, date: new Date(n.date).toISOString(), text: n.text }));
  if (feed.url) {
    try { items.push(...await episodes(feed.url, new Date(feed.since))); } catch (e) { problem = e instanceof Error ? e.message : "The feed could not be read."; }
  }
  return {
    feed: { profile: feed.profile, problem },
    mentions: feed.deals.flatMap(({ product, ...deal }) => {
      // On a claimed page the words are the creator's own: one that cannot be searched for must not stop the run.
      try { return latestMentions(items, deal).map((m) => ({ product, ...m })); } catch { return []; }
    }),
  };
}

async function openOnce(link: Work["links"][number]): Promise<LinkFinding> {
  try {
    const res = await safeFetch(link.link, { signal: AbortSignal.timeout(TIMEOUT), maxBytes: PAGE_BYTES, accept: "text/html,application/xhtml+xml", cut: true });
    return readDealPage(res.status, new TextDecoder().decode(res.body), link);
  } catch (e) {
    return { state: e instanceof FetchError && e.kind === "not_found" ? "gone" : "unread" };
  }
}

/** "Gone" is asked twice: some shops fail once and then answer. */
async function open(link: Work["links"][number]) {
  let found = await openOnce(link);
  if (found.state === "gone") found = await openOnce(link);
  return { product: link.product, ...found };
}

export async function checkDeals(work: Work) {
  const links: Awaited<ReturnType<typeof open>>[] = [];
  const waiting = [...work.links];
  const worker = async () => { for (let next = waiting.shift(); next; next = waiting.shift()) links.push(await open(next)); };
  const [creators] = await Promise.all([Promise.all(work.feeds.map(readCreator)), ...Array.from({ length: AT_ONCE }, worker)]);
  return { feeds: creators.map((c) => c.feed), mentions: creators.flatMap((c) => c.mentions), links };
}
