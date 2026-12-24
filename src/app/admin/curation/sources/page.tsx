import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Screen } from "@/components/me/Screen";
import { CurationTabs } from "@/components/seed/CurationQueue";
import { SourceUpload } from "@/components/seed/SourceUpload";
import { requireCreator } from "@/lib/creator/session";
import { finishImport, importIssues } from "@/lib/seed/actions";
import { getRequests } from "@/lib/requests/data";
import { getCuratedProfiles, getPublished, getQueue, getStoredSources, isAdmin } from "@/lib/seed/data";

export const metadata: Metadata = { title: "Sources", robots: { index: false } };
// Storing a batch of issues is a handful of database calls; leave room for a slow one.
export const maxDuration = 60;

// C18, third tab: what has been read, and the upload that adds to it. Anyone but an admin gets "not found".
export default function SourcesPage() {
  return (
    <Screen title="Curation queue" backHref="/settings">
      <Sources />
    </Screen>
  );
}

async function Sources() {
  const { db } = await requireCreator();
  if (!(await isAdmin(db))) notFound();
  const [{ candidates }, published, profiles, stored, requests] = await Promise.all([getQueue(db), getPublished(db), getCuratedProfiles(db), getStoredSources(db), getRequests(db)]);
  return (
    <>
      <CurationTabs selected="sources" waiting={candidates.length} published={published.length} requests={requests.filter((r) => r.status === "open").length} />
      <SourceUpload profiles={profiles} stored={stored} store={importIssues} finish={finishImport} />
    </>
  );
}
