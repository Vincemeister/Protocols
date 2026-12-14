import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Screen } from "@/components/me/Screen";
import { CurationTabs, PublishedReviews } from "@/components/seed/CurationQueue";
import { requireCreator } from "@/lib/creator/session";
import { fetchLogo, fetchPictures, fillLogos, refetchAllPictures, saveReview, setPictureOrder } from "@/lib/seed/actions";
import { getPublished, getQueue, isAdmin } from "@/lib/seed/data";

export const metadata: Metadata = { title: "Published reviews", robots: { index: false } };

// C18, second tab: the reviews the pipeline has published, where an admin can
// still change how much of the source each one shows. Anyone else gets "not found".
export default function PublishedPage() {
  return (
    <Screen title="Curation queue" backHref="/settings">
      <Published />
    </Screen>
  );
}

async function Published() {
  const { db } = await requireCreator();
  if (!(await isAdmin(db))) notFound();
  const [{ candidates }, published] = await Promise.all([getQueue(db), getPublished(db)]);
  return (
    <>
      <CurationTabs selected="published" waiting={candidates.length} published={published.length} />
      <PublishedReviews reviews={published} save={saveReview} fetchPictures={fetchPictures} fetchLogo={fetchLogo} fillLogos={fillLogos} refetchAll={refetchAllPictures} setOrder={setPictureOrder} />
    </>
  );
}
