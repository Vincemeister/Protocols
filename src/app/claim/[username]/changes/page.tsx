import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CreatorLoading } from "@/components/creator/CreatorScreen";
import { ChangesForm } from "@/components/requests/RequestForms";
import { getProfilePage } from "@/lib/data/public";
import { CONTACT_EMAIL } from "@/lib/legal";

export const metadata: Metadata = { title: "Ask for changes", robots: { index: false } };

interface Props { params: Promise<{ username: string }>; searchParams: Promise<{ product?: string }> }

// D2 Ask for changes to a curated page. A product page links here with ?product=, which is then already chosen.
export default function ChangesScreen(props: Props) {
  return (
    <Suspense fallback={<CreatorLoading title="Ask for changes" />}>
      <Changes {...props} />
    </Suspense>
  );
}

async function Changes({ params, searchParams }: Props) {
  const page = await getProfilePage((await params).username);
  if (!page?.profile.curated) notFound();
  const { product } = await searchParams;
  return (
    <ChangesForm
      page={{ username: page.profile.username, name: page.profile.name }} contact={CONTACT_EMAIL || undefined}
      products={page.products.map((p) => ({ id: p.id, name: p.name, list: p.list.name }))}
      chosen={page.products.some((p) => p.id === product) ? product : undefined}
    />
  );
}
