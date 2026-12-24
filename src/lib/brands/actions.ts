"use server";

import { revalidatePath, updateTag } from "next/cache";
import type { BrandBadge } from "@/components/ui/BrandChip";
import { requireCreator } from "@/lib/creator/session";
import { PUBLIC_DATA } from "@/lib/data/dataset";
import { normaliseUrl } from "@/lib/scrape/extract";
import { forgetLogo, shareLogoFromPage } from "./store";

// The Brands tab of the curation screen. As with the queue, the database
// decides who may: only an admin can change a row of `brands`.

export type BrandAnswer = { error?: string; done?: string; logo?: string | null };

const isId = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f-]{36}$/i.test(value);

/** Find a brand's logo on a page and share it. The screen calls this once per brand, so a long run is many short requests. */
export async function fetchBrandLogo(brand: string, address: string): Promise<BrandAnswer> {
  const me = await requireCreator();
  if (!isId(brand)) return { error: "That brand is no longer there." };
  const url = normaliseUrl(address); // "momentous.com" will do
  if (!url) return { error: "Paste the address of the brand's own site." };
  if (!(await shareLogoFromPage(me.db, brand, url))) return { error: "No logo could be found on that page. Try the brand's home page." };
  const { data } = await me.db.from("brands").select("logo_url").eq("id", brand).maybeSingle<{ logo_url: string | null }>();
  updateTag(PUBLIC_DATA);
  return { done: "Logo saved.", logo: data?.logo_url };
}

/** How the brand's badge looks, on every product of the brand. */
export async function setBrandBadge(brand: string, badge: BrandBadge): Promise<BrandAnswer> {
  const me = await requireCreator();
  if (!isId(brand) || !["auto", "logo", "logo_name"].includes(badge)) return { error: "That brand is no longer there." };
  const { data, error } = await me.db.from("brands").update({ badge }).eq("id", brand).select("id");
  if (error || !data?.length) return { error: "We couldn't save that. Try again." };
  updateTag(PUBLIC_DATA);
  return { done: "Saved." };
}

/** Take a wrong logo off the brand; its products show the name again. */
export async function removeBrandLogo(brand: string): Promise<BrandAnswer> {
  const me = await requireCreator();
  if (!isId(brand)) return { error: "That brand is no longer there." };
  const { data: before } = await me.db.from("brands").select("logo_url").eq("id", brand).maybeSingle<{ logo_url: string | null }>();
  const { data, error } = await me.db.from("brands").update({ logo_url: null }).eq("id", brand).select("id");
  if (error || !data?.length) return { error: "We couldn't remove it. Try again." };
  await forgetLogo(me.db, before?.logo_url);
  updateTag(PUBLIC_DATA);
  revalidatePath("/admin/curation/brands");
  return { done: "Logo removed.", logo: null };
}
