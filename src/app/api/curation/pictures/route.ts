import { NextResponse, type NextRequest } from "next/server";
import { logoFromPage, picturesFor, readProduct } from "@/lib/seed/pictures";
import { hasSupabase } from "@/lib/supabase/env";
import { createUserClient } from "@/lib/supabase/server";

// One curated product's pictures (and its brand's logo) from its own page. The
// curation screens call this once per product, a few at a time: Server
// Actions run one after another, so a creator with ninety products would take
// ninety shop pages' time in a row. The public pages are refreshed once at
// the end of a run (finishPictures), not after every product.
export const maxDuration = 60;

const NOT_FOUND = { error: "not_found" };

export async function POST(request: NextRequest) {
  if (!hasSupabase()) return NextResponse.json(NOT_FOUND, { status: 404 });
  const db = await createUserClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user || (await db.rpc("am_i_admin")).data !== true) return NextResponse.json(NOT_FOUND, { status: 404 });

  const body = (await request.json().catch(() => null)) as { product?: unknown; want?: unknown; name?: unknown; had?: unknown } | null;
  const product = typeof body?.product === "string" && /^[0-9a-f-]{36}$/i.test(body.product) ? body.product : null;
  const now = product ? await readProduct(db, product) : null;
  if (!product || !now) return NextResponse.json(NOT_FOUND, { status: 404 });
  // Only used to tell this product's pictures from others on the page.
  const name = typeof body?.name === "string" ? body.name.slice(0, 200) : undefined;

  const me = { db, uid: user.id };
  // Asked again because the first answer was lost, though its pictures were saved.
  if (body?.want === "more" && typeof body.had === "number" && now.images.length > body.had) return NextResponse.json({ found: now.images.length });
  // "more" replaces the pictures, and only when the page gives more than the product has.
  if (body?.want === "more") return NextResponse.json(await picturesFor(me, product, now.url, { moreThan: now.images.length, logo: now.needsLogo, name }));
  // Otherwise (just approved): a product that already has pictures keeps them, and is only given its logo.
  if (now.images.length) {
    if (now.needsLogo && now.url) await logoFromPage(me, product, now.url, now.images);
    return NextResponse.json({ found: now.images.length });
  }
  return NextResponse.json(await picturesFor(me, product, now.url, { logo: now.needsLogo, name }));
}
