import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Screen } from "@/components/me/Screen";
import { CurationQueue, CurationTabs } from "@/components/seed/CurationQueue";
import { requireCreator } from "@/lib/creator/session";
import { approveCandidate, rejectCandidate } from "@/lib/seed/actions";
import { getRequests, inForce } from "@/lib/requests/data";
import { getPublished, getQueue, isAdmin, suggestedList } from "@/lib/seed/data";

export const metadata: Metadata = { title: "Curation queue", robots: { index: false } };
// Approving reads the product's page and copies its pictures, which can take longer than the default ten seconds.
export const maxDuration = 60;

// C18 Curation queue: for whoever runs Favolist. Anyone else gets "not found".
export default function CurationPage() {
  return (
    <Screen title="Curation queue" backHref="/settings">
      <Queue />
    </Screen>
  );
}

async function Queue() {
  const { db } = await requireCreator();
  if (!(await isAdmin(db))) notFound();
  const [{ candidates: queued, lists }, published, requests] = await Promise.all([getQueue(db), getPublished(db), getRequests(db)]);
  // On a page whose creator asked for shorter quotes, only the short quote is offered (the database publishes no more than that).
  const { short } = inForce(requests);
  const candidates = queued.map((c) => (short.has(c.username) ? { ...c, passage: undefined } : c));
  const suggested = Object.fromEntries(candidates.map((c) => [c.id, suggestedList(c, lists)]));
  return (
    <>
      <CurationTabs selected="waiting" waiting={candidates.length} published={published.length} requests={requests.filter((r) => r.status === "open").length} />
      <CurationQueue candidates={candidates} lists={lists} suggested={suggested} approve={approveCandidate} reject={rejectCandidate} />
    </>
  );
}
