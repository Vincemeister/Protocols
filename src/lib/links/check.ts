import "server-only";
import { readDealPage } from "@/lib/deals/link";
import { FetchError, safeFetch } from "@/lib/scrape/safe-fetch";
import { sentHome, type LinkState } from "./attention";

// One batch of the product-link check (supabase/migrations/20261229110000_link_checks.sql):
// opens what the database hands out and answers what was found.

export interface LinkWork { product: string; link: string }
export interface LinkAnswer extends LinkWork { state: LinkState; http?: number }

const TIMEOUT = 8_000;
const PAGE_BYTES = 1_000_000;
/** Shops opened at the same time. */
const AT_ONCE = 8;

async function openOnce({ link }: LinkWork): Promise<{ state: LinkState; http?: number }> {
  try {
    const res = await safeFetch(link, { signal: AbortSignal.timeout(TIMEOUT), maxBytes: PAGE_BYTES, accept: "text/html,application/xhtml+xml", cut: true });
    const { state, http } = readDealPage(res.status, new TextDecoder().decode(res.body), { code: null, benefit: null });
    return { state: state === "open" && sentHome(link, res.url) ? "home" : state, http };
  } catch (e) {
    return { state: e instanceof FetchError && e.kind === "not_found" ? "gone" : "unread" };
  }
}

export async function checkLinks(work: LinkWork[]): Promise<LinkAnswer[]> {
  const answers: LinkAnswer[] = [];
  const waiting = [...work];
  const worker = async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) {
      let found = await openOnce(next);
      if (found.state === "gone") found = await openOnce(next); // some shops fail once and then answer
      answers.push({ ...next, ...found });
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  return answers;
}
