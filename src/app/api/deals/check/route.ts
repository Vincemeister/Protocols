import { revalidateTag } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { PUBLIC_DATA } from "@/lib/data/dataset";
import { checkDeals, type Work } from "@/lib/deals/check";
import { hasSupabase } from "@/lib/supabase/env";
import { createPublicClient } from "@/lib/supabase/server";

// One batch of the weekly deal check. The database calls this on Monday
// mornings with a pass that works once and for ten minutes; without one there
// is nothing to do and nothing to see (20261227210000_deal_checks.sql).
export const maxDuration = 60;

const NOT_FOUND = { error: "not_found" };

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { pass?: unknown } | null;
  const pass = typeof body?.pass === "string" && /^[0-9a-f]{64}$/.test(body.pass) ? body.pass : null;
  if (!pass || !hasSupabase()) return NextResponse.json(NOT_FOUND, { status: 404 });

  const db = createPublicClient();
  const { data: work, error } = await db.rpc("deal_check_work", { pass });
  if (error || !work) return NextResponse.json(NOT_FOUND, { status: 404 });

  const found = await checkDeals(work as Work);
  const { data: saved } = await db.rpc("deal_check_save", { pass, answers: found });
  if (saved !== true) return NextResponse.json({ ok: false }, { status: 500 });
  // Marked as old, not thrown away: nobody has to wait for a page because a date moved.
  revalidateTag(PUBLIC_DATA, "catalogue");
  return NextResponse.json({ ok: true, feeds: found.feeds.length, mentions: found.mentions.length, links: found.links.length });
}
