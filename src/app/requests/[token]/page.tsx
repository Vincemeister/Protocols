import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CreatorLoading } from "@/components/creator/CreatorScreen";
import { RequestStatus } from "@/components/requests/RequestStatus";
import { getRequest } from "@/lib/requests/data";
import { getViewer } from "@/lib/viewer";

// The address is the secret, so it is neither indexed nor passed on to the sites it links to.
export const metadata: Metadata = { title: "Your request", robots: { index: false }, referrer: "no-referrer" };

type Params = Promise<{ token: string }>;

// D3 One request about a curated page, for whoever has its link.
export default function RequestPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<CreatorLoading title="Your request" />}>
      <Request params={params} />
    </Suspense>
  );
}

async function Request({ params }: { params: Params }) {
  const { token } = await params;
  const viewer = await getViewer(); // reads the session, so what follows is always read afresh
  const request = await getRequest(token);
  if (!request) notFound();
  return <RequestStatus token={token} request={request} viewer={viewer ? { email: viewer.email, username: viewer.profile?.username } : null} />;
}
