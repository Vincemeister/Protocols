import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Screen } from "@/components/me/Screen";
import { CurationTabs } from "@/components/seed/CurationQueue";
import { PageRequests } from "@/components/seed/PageRequests";
import { requireCreator } from "@/lib/creator/session";
import { answerRequest } from "@/lib/requests/actions";
import { getRequests } from "@/lib/requests/data";
import { getPublished, getQueue, isAdmin } from "@/lib/seed/data";

export const metadata: Metadata = { title: "Page requests", robots: { index: false } };

// C18, fourth tab: claims and requests from the creators of curated pages. Anyone but an admin gets "not found".
export default function RequestsPage() {
  return (
    <Screen title="Curation queue" backHref="/settings">
      <Requests />
    </Screen>
  );
}

async function Requests() {
  const { db } = await requireCreator();
  if (!(await isAdmin(db))) notFound();
  const [{ candidates }, published, requests] = await Promise.all([getQueue(db), getPublished(db), getRequests(db)]);
  return (
    <>
      <CurationTabs selected="requests" waiting={candidates.length} published={published.length} requests={requests.filter((r) => r.status === "open").length} />
      <PageRequests requests={requests} answer={answerRequest} />
    </>
  );
}
