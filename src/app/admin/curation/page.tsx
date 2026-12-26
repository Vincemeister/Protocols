import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Screen } from "@/components/me/Screen";
import { CreatorRows, CurationTabs } from "@/components/seed/CurationTabs";
import { requireCreator } from "@/lib/creator/session";
import { countOpenRequests } from "@/lib/requests/data";
import { getOverview, isAdmin } from "@/lib/seed/data";

export const metadata: Metadata = { title: "Curation queue", robots: { index: false } };

// C18 Curation queue: for whoever runs Favolist. Anyone else gets "not found".
// The first screen is the creators with something waiting; each opens its own queue.
export default function CurationPage() {
  return (
    <Screen title="Curation queue" backHref="/settings" backExact current="Profile">
      <Creators />
    </Screen>
  );
}

async function Creators() {
  const { db } = await requireCreator();
  if (!(await isAdmin(db))) notFound();
  const [creators, requests] = await Promise.all([getOverview(db), countOpenRequests(db)]);
  return (
    <>
      <CurationTabs selected="waiting" creators={creators} requests={requests} />
      <CreatorRows creators={creators} show="waiting" />
    </>
  );
}
