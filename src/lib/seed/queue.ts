import type { CurationList, QueuedCandidate } from "./data";

// What the Waiting screen decides about candidates, apart from drawing them. Pure, tested in tests/queue.test.ts.

/** The list a candidate most likely belongs in: the one named like its category, else the profile's first. */
export function suggestedList(candidate: Pick<QueuedCandidate, "category">, lists: CurationList[]) {
  return (listNamed(candidate.category, lists) ?? lists[0])?.id;
}
function listNamed(name: string | undefined, lists: CurationList[]) {
  return name ? lists.find((l) => l.name.toLowerCase() === name.toLowerCase()) : undefined;
}

/** Below this the extraction itself was not sure. The same line is drawn in seed_overview(). */
const UNSURE = 0.6;

/** Why a person should look at a candidate before it is approved; undefined when nothing speaks against it. */
export function toCheck(c: Pick<QueuedCandidate, "doubt" | "confidence" | "category">, lists: CurationList[]): string | undefined {
  if (c.doubt) return c.doubt;
  if (c.confidence != null && c.confidence < UNSURE) return "The extraction was not sure about this one.";
  if (!listNamed(c.category, lists)) return c.category ? `There is no list called ${c.category}: choose one.` : "No list was suggested: choose one.";
  return undefined;
}

/** Which kind of candidate is being looked at. */
export type Kind = "all" | "check" | "sponsor" | "tie";
export function isKind(c: QueuedCandidate, kind: Kind, lists: CurationList[]) {
  if (kind === "check") return Boolean(toCheck(c, lists));
  if (kind === "sponsor") return c.speaker === "sponsor_read";
  if (kind === "tie") return Boolean(c.tie);
  return true;
}

/**
 * What approving everything in view approves. Anything that needs checking is
 * left waiting, unless that is exactly what is being looked at.
 */
export function inBulk(shown: QueuedCandidate[], kind: Kind, lists: CurationList[]) {
  return kind === "check" ? shown : shown.filter((c) => !toCheck(c, lists));
}

/** How many products some candidates are: mentions of the same one count once. */
export const productsIn = (candidates: Pick<QueuedCandidate, "sameAs">[]) => new Set(candidates.map((c) => c.sameAs)).size;
