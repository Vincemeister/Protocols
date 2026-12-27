import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Screen } from "@/components/me/Screen";
import { CurationTabs } from "@/components/seed/CurationTabs";
import { Deals } from "@/components/seed/Deals";
import { EmptyState } from "@/components/ui";
import { requireCreator } from "@/lib/creator/session";
import { answerDeal } from "@/lib/deals/actions";
import { getDeals } from "@/lib/deals/data";
import { countOpenRequests } from "@/lib/requests/data";
import { getOverview, isAdmin } from "@/lib/seed/data";

export const metadata: Metadata = { title: "Deals", robots: { index: false } };

// C18: what the weekly deal check found. Anyone but an admin gets "not found".
export default function DealsPage() {
  return (
    <Screen title="Curation queue" backHref="/settings" backExact current="Profile">
      <CheckedDeals />
    </Screen>
  );
}

async function CheckedDeals() {
  const { db } = await requireCreator();
  if (!(await isAdmin(db))) notFound();
  const [creators, deals, requests] = await Promise.all([getOverview(db), getDeals(db), countOpenRequests(db)]);
  return (
    <>
      <CurationTabs selected="deals" creators={creators} requests={requests} />
      {deals
        ? <Deals deals={deals} answer={answerDeal} />
        : <EmptyState icon="check" title="Deals aren't checked yet" message="They appear here once the database has its weekly check." />}
    </>
  );
}
