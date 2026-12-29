"use server";

import { revalidatePath } from "next/cache";
import { requireCreator } from "@/lib/creator/session";
import { ownersOfProducts } from "@/lib/data/owners";
import { refreshCreators } from "@/lib/data/refresh";
import { normaliseUrl } from "@/lib/scrape/extract";

// The Links tab's two answers. The database decides who may: only an admin.

export type LinkReply = { error?: string } | null;

export async function answerLink(_prev: LinkReply, form: FormData): Promise<LinkReply> {
  const { db } = await requireCreator();
  const product = String(form.get("product") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(product)) return { error: "That product is no longer there." };
  if (form.get("decision") === "works") {
    if ((await db.rpc("seed_link_works", { product })).error) return { error: "We couldn't save that. Try again." };
  } else {
    const link = normaliseUrl(String(form.get("link") ?? "").slice(0, 2000));
    if (!link) return { error: "Enter the address of a page, like shop.com/product." };
    if ((await db.rpc("seed_set_link", { product, link })).error) return { error: "We couldn't save that. Try again." };
    refreshCreators(await ownersOfProducts(db, [product]));
  }
  revalidatePath("/admin/curation/links");
  return null;
}
