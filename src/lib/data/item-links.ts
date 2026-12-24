import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import demo from "../../../supabase/seed/demo.json";
import { hasSupabase } from "@/lib/supabase/env";
import { createPublicClient } from "@/lib/supabase/server";
import { PUBLIC_DATA } from "./dataset";
import { readAll } from "./read-all";
import type { ItemLinks } from "./shared";

// Which products are the same thing (products.item_id), which are books, and
// which reviews a creator was paid for: 20261224220000_shared_items.sql.
//
// Read apart from the rest of the public dataset and allowed to fail, so the
// site builds and runs whether or not that migration is applied yet; without
// it nothing is shared and the pages say so. Row-level security applies as
// everywhere: only products a visitor may see are here.

export async function loadItemLinks(): Promise<ItemLinks> {
  "use cache";
  cacheTag(PUBLIC_DATA);
  cacheLife("minutes");

  if (!hasSupabase()) return demo.item_links as ItemLinks;

  const db = createPublicClient();
  const [products, paid] = await Promise.all([
    readAll((a, b) => db.from("products").select("id, item_id, is_book").not("item_id", "is", null).order("id").range(a, b)),
    readAll((a, b) => db.from("reviews").select("product_id").eq("sponsored", true).order("product_id").range(a, b)),
  ]);
  // Without knowing which reviews were paid for, nothing may be called a recommendation.
  if (products.error || paid.error) return { products: [], sponsored: [] };
  return {
    products: products.data.map((p) => ({ id: p.id as string, item: p.item_id as string, book: p.is_book === true })),
    sponsored: paid.data.map((r) => r.product_id as string),
  };
}
