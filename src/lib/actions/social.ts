"use server";

import { refresh, updateTag } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { carryOut } from "@/lib/auth/carry-out";
import { INTENT_COOKIE, whyOf, writeIntent, type Intent } from "@/lib/auth/intent";
import { signInHref } from "@/lib/auth/next";
import { FOLLOW_COUNTS, creatorTag } from "@/lib/data/dataset";
import { createUserClient } from "@/lib/supabase/server";
import { getViewer } from "@/lib/viewer";

// Follow and save. Each is one row added or removed as the signed-in
// user; the database's row-level rules make sure nobody can do it for someone
// else. A signed-out visitor is sent to sign in.

/** The page the button was pressed on, to return to after signing in. */
async function fromPage() {
  const page = (await headers()).get("referer");
  if (!page || !URL.canParse(page)) return null;
  const { pathname, search } = new URL(page);
  return pathname + search;
}

/** The person pressing. A visitor is sent to sign in, and what they pressed (`intent`) is done for them once they have. */
async function me(intent: Intent | null) {
  const viewer = await getViewer();
  if (viewer?.profile) return { id: viewer.profile.id, db: await createUserClient() };
  if (intent) (await cookies()).set(INTENT_COOKIE, writeIntent(intent), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 });
  if (!viewer) redirect(signInHref(await fromPage(), intent ? whyOf(intent) : undefined));
  redirect("/welcome"); // signed in, no username yet
}

export async function setFollow(profileId: string, on: boolean) {
  const intent: Intent = { kind: "follow", id: profileId };
  const { id, db } = await me(on ? intent : null);
  if (id === profileId) return;
  if (on) for (const tag of await carryOut(db, id, intent)) updateTag(tag);
  else {
    await db.from("follows").delete().match({ follower_id: id, followee_id: profileId });
    for (const tag of [creatorTag(profileId), creatorTag(id), FOLLOW_COUNTS]) updateTag(tag);
  }
}

export async function setSaved(target: { productId: string } | { listId: string }, on: boolean) {
  const intent: Intent = "productId" in target ? { kind: "product", id: target.productId } : { kind: "list", id: target.listId };
  const { id, db } = await me(on ? intent : null);
  if (on) await carryOut(db, id, intent);
  else await db.from("saves").delete().match("productId" in target ? { user_id: id, product_id: target.productId } : { user_id: id, list_id: target.listId });
  refresh(); // what someone saved is theirs alone: no public page changes
}
