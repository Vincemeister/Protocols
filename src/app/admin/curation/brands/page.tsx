import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Screen } from "@/components/me/Screen";
import { Brands } from "@/components/seed/Brands";
import { CurationTabs } from "@/components/seed/CurationQueue";
import { EmptyState } from "@/components/ui";
import { fetchBrandLogo, removeBrandLogo, setBrandBadge } from "@/lib/brands/actions";
import { getBrands } from "@/lib/brands/data";
import { requireCreator } from "@/lib/creator/session";
import { getRequests } from "@/lib/requests/data";
import { getPublished, getQueue, isAdmin } from "@/lib/seed/data";

export const metadata: Metadata = { title: "Brands", robots: { index: false } };
// Finding a logo reads the brand's site and copies the file.
export const maxDuration = 60;

// C18, third tab: one logo per brand, and how its badge looks. Anyone but an admin gets "not found".
export default function BrandsPage() {
  return (
    <Screen title="Curation queue" backHref="/settings">
      <BrandList />
    </Screen>
  );
}

async function BrandList() {
  const { db } = await requireCreator();
  if (!(await isAdmin(db))) notFound();
  const [{ candidates }, published, brands, requests] = await Promise.all([getQueue(db), getPublished(db), getBrands(db), getRequests(db)]);
  return (
    <>
      <CurationTabs selected="brands" waiting={candidates.length} published={published.length} requests={requests.filter((r) => r.status === "open").length} />
      {brands
        ? <Brands brands={brands} fetchLogo={fetchBrandLogo} setBadge={setBrandBadge} removeLogo={removeBrandLogo} />
        : <EmptyState icon="image" title="Brands aren't set up yet" message="They appear here once the database has its brands table." />}
    </>
  );
}
