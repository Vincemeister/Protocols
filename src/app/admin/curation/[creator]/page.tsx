import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Screen } from "@/components/me/Screen";
import { CurationQueue } from "@/components/seed/CurationQueue";
import { CreatorHead, CurationTabs } from "@/components/seed/CurationTabs";
import { requireCreator } from "@/lib/creator/session";
import { countOpenRequests } from "@/lib/requests/data";
import { approveCandidates, finishPictures, rejectCandidate, restoreCandidate, setPagePublic } from "@/lib/seed/actions";
import { getLists, getOverview, getWaiting, isAdmin } from "@/lib/seed/data";

type Params = Promise<{ creator: string }>;

export const metadata: Metadata = { title: "Curation queue", robots: { index: false } };
// Twenty approvals in one call, each checked word for word, can take longer than the default ten seconds.
export const maxDuration = 60;

// C18 for one creator: what is waiting for their page.
export default function CreatorQueuePage({ params }: { params: Params }) {
  return (
    <Screen title="Curation queue" backHref="/admin/curation" backExact current="Profile">
      <Queue params={params} />
    </Screen>
  );
}

async function Queue({ params }: { params: Params }) {
  const { db } = await requireCreator();
  if (!(await isAdmin(db))) notFound();
  const { creator: username } = await params;
  const creators = await getOverview(db);
  const creator = creators.find((c) => c.username === username);
  if (!creator) notFound();
  const [candidates, lists, requests] = await Promise.all([getWaiting(db, username), getLists(db, creator.id), countOpenRequests(db)]);
  return (
    <>
      <CreatorHead creator={creator} setPublic={setPagePublic} />
      <CurationTabs selected="waiting" creators={creators} creator={creator} requests={requests} />
      <CurationQueue
        key={username} candidates={candidates} lists={lists}
        actions={{ approve: approveCandidates, reject: rejectCandidate, restore: restoreCandidate, finish: finishPictures }}
      />
    </>
  );
}
