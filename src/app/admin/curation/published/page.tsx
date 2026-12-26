import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Screen } from "@/components/me/Screen";
import { CreatorRows, CurationTabs } from "@/components/seed/CurationTabs";
import { requireCreator } from "@/lib/creator/session";
import { countOpenRequests } from "@/lib/requests/data";
import { getOverview, isAdmin } from "@/lib/seed/data";

export const metadata: Metadata = { title: "Published reviews", robots: { index: false } };

// C18, second tab: the creators with something published; each opens its own list. Anyone but an admin gets "not found".
export default function PublishedPage() {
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
      <CurationTabs selected="published" creators={creators} requests={requests} />
      <CreatorRows creators={creators} show="published" />
    </>
  );
}
