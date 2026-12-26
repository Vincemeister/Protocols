import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Screen } from "@/components/me/Screen";
import { Brands } from "@/components/seed/Brands";
import { CurationTabs } from "@/components/seed/CurationTabs";
import { EmptyState } from "@/components/ui";
import { fetchBrandLogo, removeBrandLogo, setBrandBadge } from "@/lib/brands/actions";
import { getBrands } from "@/lib/brands/data";
import { requireCreator } from "@/lib/creator/session";
import { countOpenRequests } from "@/lib/requests/data";
import { getOverview, isAdmin } from "@/lib/seed/data";

export const metadata: Metadata = { title: "Brands", robots: { index: false } };
// Finding a logo reads the brand's site and copies the file.
export const maxDuration = 60;

// C18, third tab: one logo per brand, and how its badge looks. Anyone but an admin gets "not found".
export default function BrandsPage() {
  return (
    <Screen title="Curation queue" backHref="/settings" backExact current="Profile">
      <BrandList />
    </Screen>
  );
}

async function BrandList() {
  const { db } = await requireCreator();
  if (!(await isAdmin(db))) notFound();
  const [creators, brands, requests] = await Promise.all([getOverview(db), getBrands(db), countOpenRequests(db)]);
  return (
    <>
      <CurationTabs selected="brands" creators={creators} requests={requests} />
      {brands
        ? <Brands brands={brands} fetchLogo={fetchBrandLogo} setBadge={setBrandBadge} removeLogo={removeBrandLogo} />
        : <EmptyState icon="image" title="Brands aren't set up yet" message="They appear here once the database has its brands table." />}
    </>
  );
}
