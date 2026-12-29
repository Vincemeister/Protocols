import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DEAL_COLUMNS } from "@/lib/creator/deal";
import { dealFields, type DealFields, type StoredDeal } from "@/lib/creator/deal-form";
import { dealOf } from "@/lib/data/deal";
import { dealNote, type DealNote } from "./deal-note";

// The signed-in creator's private views (phase 4): notifications, who follows
// whom, their referral codes, their own profile as stored. Read as the user;
// never cached.

export interface MyProfile {
  id: string; username: string; name: string; avatar?: string; bio: string; about: string;
  links: { kind: string; url: string }[]; isPublic: boolean; theme: "light" | "dark" | null;
}

export async function getMyProfile(db: SupabaseClient): Promise<MyProfile | null> {
  const { data } = await db.rpc("my_profile").maybeSingle<{
    id: string; username: string; display_name: string; avatar_url: string | null; bio: string | null; about: string | null;
    links: { kind: string; url: string }[] | null; is_public: boolean; theme: "light" | "dark" | null;
  }>();
  if (!data) return null;
  return {
    id: data.id, username: data.username, name: data.display_name, avatar: data.avatar_url ?? undefined, bio: data.bio ?? "",
    about: data.about ?? "", links: data.links ?? [], isPublic: data.is_public, theme: data.theme,
  };
}

/** The two about a deal come from the weekly check, on a page its creator has claimed. */
export type NotificationKind = "follow" | "save" | "request" | "deal_hidden" | "deal_changed";

export interface MyNotification {
  id: string; kind: NotificationKind; actorId: string; read: boolean; createdAt: string;
  productId: string | null; listId: string | null;
}

export async function getNotifications(db: SupabaseClient, profileId: string, limit = 50): Promise<MyNotification[]> {
  const { data } = await db.from("notifications")
    .select("id, kind, actor_id, read_at, created_at, target_product_id, target_list_id")
    .eq("user_id", profileId).order("created_at", { ascending: false }).limit(limit);
  type Row = { id: string; kind: NotificationKind; actor_id: string; read_at: string | null; created_at: string; target_product_id: string | null; target_list_id: string | null };
  return ((data ?? []) as Row[]).map((n) => ({
    id: n.id, kind: n.kind, actorId: n.actor_id, read: Boolean(n.read_at), createdAt: n.created_at, productId: n.target_product_id, listId: n.target_list_id,
  }));
}

export async function countUnread(db: SupabaseClient, profileId: string) {
  const { count } = await db.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", profileId).is("read_at", null);
  return count ?? 0;
}

/** Ids of the profiles that follow the creator, and of those the creator follows, newest first. */
export async function getFollowIds(db: SupabaseClient, profileId: string) {
  const [followers, following] = await Promise.all([
    db.from("follows").select("follower_id").eq("followee_id", profileId).order("created_at", { ascending: false }),
    db.from("follows").select("followee_id").eq("follower_id", profileId).order("created_at", { ascending: false }),
  ]);
  return {
    followers: (followers.data ?? []).map((r) => r.follower_id as string),
    following: (following.data ?? []).map((r) => r.followee_id as string),
  };
}

export interface MyReferral {
  productId: string; name: string; image?: string; listName: string; reviewed: boolean;
  deal: DealFields;
  /** "20% off at", in front of the code or address. */
  label?: string;
  note?: DealNote;
}

/** C10: every product of the creator's with its deal: what needs a look first, then the other deals, then products without one. */
export async function getMyReferrals(db: SupabaseClient, profileId: string): Promise<MyReferral[]> {
  const { data } = await db.from("products")
    .select(`id, name, image_url, created_at, lists(name), referral_codes(${DEAL_COLUMNS}, status, link_gone_at, check_result), reviews(published_at)`)
    .eq("owner_id", profileId).order("created_at", { ascending: false });
  type One<T> = T | T[] | null;
  type Row = { id: string; name: string; image_url: string | null; lists: One<{ name: string }>; referral_codes: One<StoredDeal & Parameters<typeof dealNote>[0]>; reviews: One<{ published_at: string | null }> };
  const one = <T,>(v: One<T>) => (Array.isArray(v) ? v[0] : v) ?? null;
  const now = new Date();
  const rows = ((data ?? []) as unknown as Row[]).map((p) => {
    const row = one(p.referral_codes);
    const deal = row ? dealOf(row) : undefined;
    return {
      productId: p.id, name: p.name, image: p.image_url ?? undefined, listName: one(p.lists)?.name ?? "",
      reviewed: Boolean(one(p.reviews)?.published_at), deal: dealFields(row),
      label: row?.benefit_text ? `${row.benefit_text} ${deal?.code ? "with" : "at"}` : row?.link && !row.code ? "Link" : undefined,
      note: row && deal ? dealNote(row, now) : undefined,
    };
  });
  const rank = (r: MyReferral) => (r.note?.state ? 0 : r.deal.code ? 1 : 2);
  return rows.sort((a, b) => rank(a) - rank(b)); // stable: newest first within each
}
