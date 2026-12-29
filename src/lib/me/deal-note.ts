import { dealState } from "@/lib/data/deal";
import type { CodeRow } from "@/lib/data/dataset";
import type { DealRow } from "@/lib/deals/attention";
import { shortDate } from "@/lib/format";

// What a creator should know about one of their deals, under Referral codes:
// that it is off their page and why, or what the weekly check came across.
// Pure. "Save it again" is how they say it is still on (dealChange, confirm).

export interface DealNote {
  /** `off`: visitors don't see it. `look`: they do, but something is not right. */
  state?: "off" | "look";
  text: string;
  /** The episode or issue it is about. */
  href?: string;
}

type Row = Pick<CodeRow, "status" | "last_seen_at" | "ends_on" | "limited" | "link_gone_at"> & { check_result?: DealRow["result"] };

export function dealNote(row: Row, now: Date): DealNote | undefined {
  const seen = row.last_seen_at ? shortDate(row.last_seen_at) : undefined;
  if (row.status === "retired") return { state: "off", text: "Taken down. Save it again if the deal is still on." };
  const state = dealState({ ...row, link_gone_at: null }, now);
  if (!state && row.ends_on) return { state: "off", text: `Ended ${shortDate(row.ends_on)}. Give it a new last day, or remove it.` };
  const changed = row.check_result?.changed;
  const said = changed && { text: `On ${shortDate(changed.date)} you said: “${changed.line ?? ""}”`, href: changed.url };
  if (!state && said) return { state: "off", ...said };
  if (!state) return seen ? { state: "off", text: `Last mentioned ${seen}. Save it again if the deal is still on.` } : undefined;
  if (row.link_gone_at) return { state: "off", text: "Its link didn't open two weeks in a row. It comes back by itself if the link opens, or save it again if the deal is still on." };
  if (said) return { state: "look", ...said };
  const gone = row.check_result?.gone_since;
  // Said to be still on since: then it is left alone.
  if (gone && row.last_seen_at && Date.parse(gone) > Date.parse(row.last_seen_at)) return { state: "look", text: "Its link didn't open in the last check. If it still doesn't next week, the deal comes off your page." };
  if (state === "stale") return { state: "look", text: `Shown as “Not seen since ${seen}”. Save it again if the deal is still on.` };
  if (row.ends_on) return { text: `Ends ${shortDate(row.ends_on)}` };
  return seen ? { text: `${row.limited ? "Limited time, last" : "Last"} mentioned ${seen}` } : undefined;
}
