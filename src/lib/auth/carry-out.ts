import "server-only";
import { FOLLOW_COUNTS, creatorTag } from "@/lib/data/dataset";
import type { createUserClient } from "@/lib/supabase/server";
import type { Intent } from "./intent";

type Db = Awaited<ReturnType<typeof createUserClient>>;

/**
 * One follow or save, written as the signed-in person `me`. Answers the tags
 * of the public pages that show it: a Server Action and a route have different
 * ways to refresh those (updateTag and revalidateTag). A creator or product
 * that is gone by now is refused by the database, and nothing happens.
 */
export async function carryOut(db: Db, me: string, { kind, id }: Intent): Promise<string[]> {
  if (kind === "follow") {
    if (id === me) return [];
    await db.from("follows").upsert({ follower_id: me, followee_id: id }, { ignoreDuplicates: true });
    // Only what shows these counts is made anew: both creators' own pages, and the lists of people.
    return [creatorTag(id), creatorTag(me), FOLLOW_COUNTS];
  }
  const row: Record<string, string> = kind === "product" ? { user_id: me, product_id: id } : { user_id: me, list_id: id };
  const { count } = await db.from("saves").select("id", { count: "exact", head: true }).match(row);
  if (!count) await db.from("saves").insert(row);
  return []; // what someone saved is theirs alone: no public page changes
}
