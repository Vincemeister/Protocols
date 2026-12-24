import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { BrandBadge } from "@/components/ui/BrandChip";

/** A brand as the Brands screen shows it: its shared logo, how its badge looks, and where its products lead. */
export interface Brand { id: string; name: string; logo?: string; badge: BrandBadge; products: number; pages: string[] }

/** Null when the database has no brands yet (the code may be up before its migration). */
export async function getBrands(db: SupabaseClient): Promise<Brand[] | null> {
  const { data, error } = await db.rpc("seed_brands");
  if (error) return null;
  return ((data ?? []) as { id: string; name: string; logo_url: string | null; badge: BrandBadge; products: number; pages: string[] }[])
    .map((b) => ({ id: b.id, name: b.name, logo: b.logo_url ?? undefined, badge: b.badge, products: b.products, pages: b.pages }));
}
