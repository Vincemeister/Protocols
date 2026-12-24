import "server-only";
import type { BrandBadge } from "@/components/ui/BrandChip";

interface BrandRow { id: string; logo_url: string; badge: BrandBadge }
interface LinkRow { id: string; brand_id: string | null; show_brand_logo: boolean }

/** What the brand chip needs of a product; `brand_logo_url` is the product's own copy until its brand has a shared one. */
export interface BrandedRow { id: string; brand_logo_url?: string | null; brand?: string | null; brand_badge?: BrandBadge; brand_is_author?: boolean }

/**
 * Give each product the logo its brand shares, and how the badge looks. A
 * product with a brand's name but no brand is a book, whose "brand" is its
 * author (the migration's rule), and is marked so. A creator who left the logo off a product gets the name alone.
 */
export function applyBrands<T extends BrandedRow>(products: T[], brands: BrandRow[], links: LinkRow[]): T[] {
  const brandOf = new Map(brands.map((b) => [b.id, b]));
  const linkOf = new Map(links.map((l) => [l.id, l]));
  return products.map((p) => {
    const link = linkOf.get(p.id);
    if (!link) return p;
    if (p.brand && !link.brand_id) return { ...p, brand_is_author: true };
    if (!link.show_brand_logo) return { ...p, brand_logo_url: null };
    const brand = link.brand_id ? brandOf.get(link.brand_id) : undefined;
    return brand ? { ...p, brand_logo_url: brand.logo_url, brand_badge: brand.badge } : p;
  });
}
