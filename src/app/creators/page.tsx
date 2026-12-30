import type { Metadata } from "next";
import { Directory } from "@/components/discover/Directory";
import { AppFrame } from "@/components/frame/AppFrame";
import { EmptyState, TopBar } from "@/components/ui";
import { getDirectory } from "@/lib/data/discover";
import { pageMeta } from "@/lib/share/meta";

export const metadata: Metadata = pageMeta({
  title: "Creators",
  description: "Everyone with a page here, and the products they actually use.",
  path: "/creators",
});

// A6 The creators directory, on a page of its own: open to visitors, linked from the landing page and from Search.
export default async function CreatorsPage() {
  const entries = await getDirectory();
  return (
    <AppFrame current="Creators">
      <TopBar title="Creators" backHref="/search" backLabel="Back to search" />
      {entries.length ? <Directory entries={entries} /> : <EmptyState icon="user" title="No creators yet" message="Creators show up here once their first product is published." />}
    </AppFrame>
  );
}
