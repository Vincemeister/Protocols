import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BrandScreen } from "@/components/discover/BrandScreen";
import { reachText } from "@/lib/data/brand-reach";
import { getBrandPage } from "@/lib/data/discover";
import { SAMPLE } from "@/lib/data/public";
import { pageMeta } from "@/lib/share/meta";

type Params = Promise<{ brand: string }>;

// Only the sample is built ahead (see SAMPLE); a brand's page is built on its first visit and kept.
export function generateStaticParams() {
  return [{ brand: SAMPLE }];
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const brand = await getBrandPage((await params).brand);
  if (!brand) return { title: "Not found" };
  return pageMeta({ title: brand.name, description: `${brand.name} is ${reachText(brand)}, in their own words.`, path: brand.href, hidden: brand.creators < 2 });
}

/** One brand across creators. "brand" has never been free as a username, so the address is nobody's page. */
export default async function Page({ params }: { params: Params }) {
  const brand = await getBrandPage((await params).brand);
  if (!brand) notFound();
  return <BrandScreen brand={brand} />;
}
