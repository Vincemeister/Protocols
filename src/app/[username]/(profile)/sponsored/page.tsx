import { notFound } from "next/navigation";
import { ProductFeed } from "@/components/public/ProductFeed";
import { getProfilePage } from "@/lib/data/public";

// A1 · Sponsored tab: the Products tab filtered to what the creator was paid to recommend, so a visitor can tell
// it from the rest (Vini, 26 Dec 2026). Not in the design: the Codes tab's layout, for another filter.
export default async function SponsoredTab({ params }: { params: Promise<{ username: string }> }) {
  const page = await getProfilePage((await params).username);
  if (!page) return null;
  if (!page.sponsored.length) notFound(); // the tab only exists for creators with a sponsored product
  return <ProductFeed products={page.sponsored} profile={page.profile} as="profile" />;
}
