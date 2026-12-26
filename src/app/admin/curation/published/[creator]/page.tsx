import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Screen } from "@/components/me/Screen";
import { CreatorHead, CurationTabs } from "@/components/seed/CurationTabs";
import { PublishedReviews } from "@/components/seed/PublishedReviews";
import { requireCreator } from "@/lib/creator/session";
import { countOpenRequests } from "@/lib/requests/data";
import { fetchLogo, fetchPictures, finishPictures, moveProduct, saveReview, setPagePublic, setPictureOrder, takeBack } from "@/lib/seed/actions";
import { getLists, getOverview, getPublishedOf, isAdmin } from "@/lib/seed/data";

type Params = Promise<{ creator: string }>;

export const metadata: Metadata = { title: "Published reviews", robots: { index: false } };
// Fetching pictures reads a shop's page and copies up to ten of them, which can take longer than the default ten seconds.
export const maxDuration = 60;

// C18, second tab, for one creator: what the pipeline has published on their page, where an admin can still change it.
export default function CreatorPublishedPage({ params }: { params: Params }) {
  return (
    <Screen title="Curation queue" backHref="/admin/curation/published" backExact current="Profile">
      <Published params={params} />
    </Screen>
  );
}

async function Published({ params }: { params: Params }) {
  const { db } = await requireCreator();
  if (!(await isAdmin(db))) notFound();
  const { creator: username } = await params;
  const creators = await getOverview(db);
  const creator = creators.find((c) => c.username === username);
  if (!creator) notFound();
  const [reviews, lists, requests] = await Promise.all([getPublishedOf(db, username), getLists(db, creator.id), countOpenRequests(db)]);
  return (
    <>
      <CreatorHead creator={creator} setPublic={setPagePublic} />
      <CurationTabs selected="published" creators={creators} creator={creator} requests={requests} />
      <PublishedReviews
        key={username} reviews={reviews} lists={lists}
        actions={{ save: saveReview, fetchPictures, fetchLogo, setOrder: setPictureOrder, move: moveProduct, takeBack, finish: finishPictures }}
      />
    </>
  );
}
