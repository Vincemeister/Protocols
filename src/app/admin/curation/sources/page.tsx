import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Screen } from "@/components/me/Screen";
import { CurationTabs } from "@/components/seed/CurationTabs";
import { SourceUpload } from "@/components/seed/SourceUpload";
import { requireCreator } from "@/lib/creator/session";
import { countOpenRequests } from "@/lib/requests/data";
import { finishImport, importIssues } from "@/lib/seed/actions";
import { getCuratedProfiles, getOverview, getStoredSources, isAdmin } from "@/lib/seed/data";

export const metadata: Metadata = { title: "Sources", robots: { index: false } };
// Storing a batch of issues is a handful of database calls; leave room for a slow one.
export const maxDuration = 60;

// C18, third tab: what has been read, and the upload that adds to it. Anyone but an admin gets "not found".
export default function SourcesPage() {
  return (
    <Screen title="Curation queue" backHref="/settings" backExact current="Profile">
      <Sources />
    </Screen>
  );
}

async function Sources() {
  const { db } = await requireCreator();
  if (!(await isAdmin(db))) notFound();
  const [creators, profiles, stored, requests] = await Promise.all([getOverview(db), getCuratedProfiles(db), getStoredSources(db), countOpenRequests(db)]);
  return (
    <>
      <CurationTabs selected="sources" creators={creators} requests={requests} />
      <SourceUpload profiles={profiles} stored={stored} store={importIssues} finish={finishImport} />
    </>
  );
}
