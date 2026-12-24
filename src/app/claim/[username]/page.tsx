import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CreatorLoading } from "@/components/creator/CreatorScreen";
import { ClaimForm } from "@/components/requests/RequestForms";
import { getProfilePage } from "@/lib/data/public";
import { CONTACT_EMAIL } from "@/lib/legal";

export const metadata: Metadata = { title: "Claim this page", robots: { index: false } };

type Params = Promise<{ username: string }>;

// D1 Claim a curated page. Only curated pages have one; a creator's own page answers "not found".
export default function ClaimScreen({ params }: { params: Params }) {
  return (
    <Suspense fallback={<CreatorLoading title="Claim this page" />}>
      <Claim params={params} />
    </Suspense>
  );
}

async function Claim({ params }: { params: Params }) {
  const page = await getProfilePage((await params).username);
  if (!page?.profile.curated) notFound();
  return <ClaimForm page={{ username: page.profile.username, name: page.profile.name }} contact={CONTACT_EMAIL || undefined} />;
}
