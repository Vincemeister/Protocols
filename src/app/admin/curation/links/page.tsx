import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Screen } from "@/components/me/Screen";
import { CurationTabs } from "@/components/seed/CurationTabs";
import { ProductLinks } from "@/components/seed/ProductLinks";
import { EmptyState } from "@/components/ui";
import { requireCreator } from "@/lib/creator/session";
import { answerLink } from "@/lib/links/actions";
import { getLinks } from "@/lib/links/data";
import { countOpenRequests } from "@/lib/requests/data";
import { getOverview, isAdmin } from "@/lib/seed/data";

export const metadata: Metadata = { title: "Links", robots: { index: false } };

// C18: product links that no longer lead anywhere. Anyone but an admin gets "not found".
export default function LinksPage() {
  return (
    <Screen title="Curation queue" backHref="/settings" backExact current="Profile">
      <CheckedLinks />
    </Screen>
  );
}

async function CheckedLinks() {
  const { db } = await requireCreator();
  if (!(await isAdmin(db))) notFound();
  const [creators, links, requests] = await Promise.all([getOverview(db), getLinks(db), countOpenRequests(db)]);
  return (
    <>
      <CurationTabs selected="links" creators={creators} requests={requests} />
      {links
        ? <ProductLinks links={links} answer={answerLink} />
        : <EmptyState icon="check" title="Links aren't checked yet" message="They appear here once the database has its weekly check." />}
    </>
  );
}
