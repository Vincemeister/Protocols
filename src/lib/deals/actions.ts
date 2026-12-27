"use server";

import { revalidatePath } from "next/cache";
import { requireCreator } from "@/lib/creator/session";
import { ownersOfProducts } from "@/lib/data/owners";
import { refreshCreators } from "@/lib/data/refresh";

// The Deals tab's two answers. The database decides who may: only an admin.

export type DealAnswer = { error?: string; done?: "saved" | "taken down" | "put back" } | null;

export async function answerDeal(_prev: DealAnswer, form: FormData): Promise<DealAnswer> {
  const { db } = await requireCreator();
  const product = String(form.get("product") ?? "");
  const decision = form.get("decision");
  if (!/^[0-9a-f-]{36}$/i.test(product)) return { error: "That deal is no longer there." };
  let failed: boolean;
  if (decision === "save") {
    const terms = String(form.get("terms") ?? "").trim();
    if (!terms || terms.length > 200) return { error: "Write the offer in 1 to 200 characters." };
    failed = Boolean((await db.rpc("seed_set_deal_terms", { product, terms })).error);
  } else {
    failed = Boolean((await db.rpc("seed_retire_deal", { product, retired: decision !== "undo" })).error);
  }
  if (failed) return { error: "We couldn't save that. Try again." };
  refreshCreators(await ownersOfProducts(db, [product]));
  // Saved terms leave the list at once; a deal taken down stays a moment, with its Undo.
  if (decision === "save") revalidatePath("/admin/curation/deals");
  return { done: decision === "save" ? "saved" : decision === "undo" ? "put back" : "taken down" };
}
