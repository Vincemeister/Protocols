import { NextResponse, type NextRequest } from "next/server";
import { checkLinks, type LinkWork } from "@/lib/links/check";
import { hasSupabase } from "@/lib/supabase/env";
import { createPublicClient } from "@/lib/supabase/server";

// One batch of the product-link check. The database calls this on Mondays
// with a pass that works once and for ten minutes; without one there is
// nothing to do and nothing to see (20261229120000_link_checks.sql).
export const maxDuration = 60;

const NOT_FOUND = { error: "not_found" };

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { pass?: unknown } | null;
  const pass = typeof body?.pass === "string" && /^[0-9a-f]{64}$/.test(body.pass) ? body.pass : null;
  if (!pass || !hasSupabase()) return NextResponse.json(NOT_FOUND, { status: 404 });

  const db = createPublicClient();
  const { data: work, error } = await db.rpc("link_check_work", { pass });
  if (error || !work) return NextResponse.json(NOT_FOUND, { status: 404 });

  const answers = await checkLinks(work as LinkWork[]);
  const { data: saved } = await db.rpc("link_check_save", { pass, answers });
  // No public page shows anything of this, so none has to be made again.
  return saved === true ? NextResponse.json({ ok: true, links: answers.length }) : NextResponse.json({ ok: false }, { status: 500 });
}
