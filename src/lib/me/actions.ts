"use server";

import { updateTag } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { FormState } from "@/lib/creator/actions";
import { readDeal, writeDeal } from "@/lib/creator/deal";
import { MAX_BENEFIT, MAX_CODE, dealChange } from "@/lib/creator/deal-form";
import { storeImageFile } from "@/lib/creator/images";
import { ownFolder, ownImagePaths } from "@/lib/creator/pictures";
import { requireCreator } from "@/lib/creator/session";
import { USERNAME_PATTERN } from "@/lib/creator/slug";
import { FOLLOW_COUNTS, creatorTag } from "@/lib/data/dataset";
import { refreshCreators, refreshEverything } from "@/lib/data/refresh";
import { normaliseUrl } from "@/lib/scrape/extract";
import { createUserClient } from "@/lib/supabase/server";
import { getViewer } from "@/lib/viewer";

// The writes behind the phase 4 screens: referral codes, notifications,
// followers, settings, and the three deletions. As everywhere, row-level
// security is the guard; the checks here are for readable messages.

const text = (form: FormData, key: string, max: number) => String(form.get(key) ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const isId = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

/** What a form shows after a save that stays on the same screen. */
export interface SavedState extends FormState { saved?: boolean }

// --- C10 Referrals ---------------------------------------------------------

/** Sets, changes, confirms or (with an empty code) removes the deal of one product. */
export async function saveCode(_prev: SavedState, form: FormData): Promise<SavedState> {
  const me = await requireCreator();
  const productId = text(form, "product", 40);
  if (!isId(productId)) return { error: "That product no longer exists." };
  const before = await readDeal(me.db, productId);
  if (before === undefined) return { error: "We couldn't save the code. Try again." };
  const change = dealChange(before, { code: text(form, "code", MAX_CODE), benefit: text(form, "benefit", MAX_BENEFIT), ends: text(form, "ends", 10) }, new Date(), true);
  if ("fields" in change) return { fields: change.fields };
  if (!(await writeDeal(me.db, productId, before, change))) return { error: "We couldn't save the code. Try again." };
  refreshCreators([me.profile.id]);
  return { saved: true };
}

// --- C11 Notifications -----------------------------------------------------

export async function markAllRead(): Promise<void> {
  const me = await requireCreator();
  await me.db.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", me.profile.id).is("read_at", null);
}

// --- C12 Followers ---------------------------------------------------------

export async function removeFollower(followerId: string): Promise<void> {
  const me = await requireCreator();
  if (!isId(followerId)) return;
  await me.db.from("follows").delete().match({ follower_id: followerId, followee_id: me.profile.id });
  // As a follow does (setFollow): both creators' pages, and the lists of people.
  updateTag(creatorTag(me.profile.id));
  updateTag(creatorTag(followerId));
  updateTag(FOLLOW_COUNTS);
}

// --- C14 Settings: profile -------------------------------------------------

const LINK_KINDS = ["youtube", "instagram", "tiktok", "x", "website"];

function linkKind(url: string) {
  const host = new URL(url).hostname.replace(/^www\./, "");
  if (/(^|\.)youtube\.com$|^youtu\.be$/.test(host)) return "youtube";
  if (/(^|\.)instagram\.com$/.test(host)) return "instagram";
  if (/(^|\.)tiktok\.com$/.test(host)) return "tiktok";
  if (/^(x|twitter)\.com$/.test(host)) return "x";
  return "website";
}

export async function saveProfile(_prev: SavedState, form: FormData): Promise<SavedState> {
  const me = await requireCreator();
  const name = text(form, "name", 60);
  const username = text(form, "username", 30).toLowerCase();
  const fields: Record<string, string> = {};
  if (!name) fields.name = "Enter the name people know you by.";
  if (!USERNAME_PATTERN.test(username)) fields.username = "3 to 30 characters: letters, numbers, dots and underscores.";

  // Up to four links, in the order given; the kind (and so the icon) follows the address.
  const links: { kind: string; url: string }[] = [];
  form.getAll("link").map(String).forEach((raw, i) => {
    if (!raw.trim()) return;
    const url = normaliseUrl(raw);
    if (!url) fields[`link${i}`] = "That doesn't look like a web address.";
    else if (links.length < 4) links.push({ kind: linkKind(url), url });
  });
  if (Object.keys(fields).length) return { fields };

  const changes: Record<string, unknown> = {
    display_name: name, username, bio: text(form, "bio", 80) || null,
    about: String(form.get("about") ?? "").replace(/\r\n/g, "\n").trim().slice(0, 1500) || null,
    links: links.filter((l) => LINK_KINDS.includes(l.kind)),
  };
  const avatar = await storeImageFile(me.db, me.uid, form.get("avatar_file"));
  if (avatar) changes.avatar_url = avatar;
  else if (form.get("avatar_removed") === "1") changes.avatar_url = null;

  const { error } = await me.db.from("profiles").update(changes).eq("id", me.profile.id);
  if (error) {
    if (error.code === "23505" || error.code === "23514") return { fields: { username: "That username is taken. Try another." } };
    return { error: "We couldn't save that. Try again." };
  }
  if (username === me.profile.username) refreshCreators([me.profile.id]);
  else refreshEverything();
  // A new username is a new address for every page of theirs: start again from the settings screen.
  if (username !== me.profile.username) redirect("/settings/profile?saved=1");
  return { saved: true };
}

// --- C15 Settings: account -------------------------------------------------

export async function changeEmail(_prev: SavedState, form: FormData): Promise<SavedState> {
  const me = await requireCreator();
  const email = text(form, "email", 200).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { fields: { email: "Enter an email address, like you@example.com." } };
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (host?.startsWith("localhost") ? "http" : "https");
  // Supabase emails a link to the new address; the change takes effect when it is opened.
  const { error } = await me.db.auth.updateUser({ email }, { emailRedirectTo: `${proto}://${host}/auth/callback` });
  if (error) {
    return { fields: { email: error.status === 422 ? "That address is already in use, or is the one you have now." : "We couldn't send the confirmation. Try again in a minute." } };
  }
  return { saved: true };
}

// --- C16 Settings: privacy, and the theme ----------------------------------

export async function savePrivacy(_prev: SavedState, form: FormData): Promise<SavedState> {
  const me = await requireCreator();
  const { error } = await me.db.from("profiles").update({ is_public: form.get("is_public") === "on" }).eq("id", me.profile.id);
  if (error) return { error: "We couldn't save that. Try again." };
  refreshEverything();
  return { saved: true };
}

/**
 * Remembers the theme with the account too, so it follows the creator to
 * another device. The cookie has already applied it on this one, so this
 * never redirects or complains: signed out, it simply does nothing.
 */
export async function saveTheme(theme: "light" | "dark" | null): Promise<void> {
  const viewer = await getViewer();
  if (!viewer?.profile) return;
  const db = await createUserClient();
  await db.from("profiles").update({ theme }).eq("id", viewer.profile.id);
}

// --- C17 Deletions ---------------------------------------------------------

type Me = Awaited<ReturnType<typeof requireCreator>>;
interface ProductFiles { id: string; image_url: string | null; image_urls: string[] | null; brand_logo_url: string | null }
const PRODUCT_FILES = "id, image_url, image_urls, brand_logo_url";

/**
 * The recordings of these products' reviews, read before the rows go
 * (they go with the product, by foreign key). Paths in the "audio" bucket.
 */
async function recordingsOf(me: Me, products: ProductFiles[]) {
  if (!products.length) return [];
  const { data } = await me.db.from("reviews").select("audio_url").in("product_id", products.map((p) => p.id));
  return (data ?? []).map((r) => r.audio_url as string | null).filter((path): path is string => Boolean(path && path.startsWith(`${me.uid}/`) && !path.includes("..")));
}

/**
 * Deleted means gone: the pictures, brand logos and recordings of deleted
 * products are removed from storage too, not only their rows. Called after
 * the rows are deleted, and never in the way of that: if a file cannot be
 * removed now, deleting the account later still empties the folders.
 */
async function forgetFiles(me: Me, products: ProductFiles[], recordings: string[]) {
  const folder = ownFolder(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "", me.uid);
  const filesOf = (rows: ProductFiles[]) => ownImagePaths(rows.flatMap((p) => [p.image_url, p.brand_logo_url, ...(p.image_urls ?? [])]), folder, me.uid);
  // A file another of their products still shows stays (none should be shared, but a missing picture is worse than a leftover file).
  const { data: rest, error } = await me.db.from("products").select(PRODUCT_FILES).eq("owner_id", me.profile.id);
  if (error) return;
  const inUse = new Set(filesOf((rest ?? []) as ProductFiles[]));
  // So does a logo its brand shows on other creators' products too (the first shared logos were such copies).
  const logos = products.map((p) => p.brand_logo_url).filter((url): url is string => Boolean(url));
  const { data: shared } = logos.length ? await me.db.from("brands").select("logo_url").in("logo_url", logos) : { data: [] };
  for (const path of ownImagePaths((shared ?? []).map((b) => b.logo_url as string), folder, me.uid)) inUse.add(path);
  const images = filesOf(products).filter((path) => !inUse.has(path));
  await Promise.all([
    images.length ? me.db.storage.from("images").remove(images) : null,
    recordings.length ? me.db.storage.from("audio").remove(recordings) : null,
  ]).catch(() => undefined);
}

export async function deleteProduct(productId: string): Promise<{ error: string } | void> {
  const me = await requireCreator();
  if (!isId(productId)) return { error: "That product no longer exists." };
  const { data: product } = await me.db.from("products").select(`list_id, ${PRODUCT_FILES}`).eq("id", productId).eq("owner_id", me.profile.id).maybeSingle<ProductFiles & { list_id: string }>();
  if (!product) return { error: "That product no longer exists." };
  const recordings = await recordingsOf(me, [product]);
  const { error } = await me.db.from("products").delete().eq("id", productId).eq("owner_id", me.profile.id);
  if (error) return { error: "We couldn't delete it. Try again." };
  await forgetFiles(me, [product], recordings);
  refreshEverything();
  redirect(`/lists/${product.list_id}/edit`);
}

export async function deleteList(listId: string): Promise<{ error: string } | void> {
  const me = await requireCreator();
  if (!isId(listId)) return { error: "That list no longer exists." };
  const { data } = await me.db.from("products").select(PRODUCT_FILES).eq("list_id", listId).eq("owner_id", me.profile.id);
  const products = (data ?? []) as ProductFiles[];
  const recordings = await recordingsOf(me, products);
  // Its products, with their reviews and codes, go with it (foreign keys).
  const { error } = await me.db.from("lists").delete().eq("id", listId).eq("owner_id", me.profile.id);
  if (error) return { error: "We couldn't delete it. Try again." };
  await forgetFiles(me, products, recordings);
  refreshEverything();
  redirect("/lists");
}

/** Empties one of the user's storage folders, a hundred files at a time. */
async function emptyFolder(me: Me, bucket: string) {
  for (let round = 0; round < 20; round++) {
    const { data } = await me.db.storage.from(bucket).list(me.uid, { limit: 100 });
    if (!data?.length) return;
    const { error } = await me.db.storage.from(bucket).remove(data.map((f) => `${me.uid}/${f.name}`));
    if (error) return;
  }
}

export async function deleteAccount(confirmation: string): Promise<{ error: string } | void> {
  const me = await requireCreator();
  if (confirmation.trim().toLowerCase() !== me.profile.username.toLowerCase()) return { error: "Type your username exactly to confirm." };
  // Pictures and recordings first (the database function cannot reach storage), then everything else.
  await Promise.all([emptyFolder(me, "images"), emptyFolder(me, "audio")]);
  const { error } = await me.db.rpc("delete_my_account");
  if (error) return { error: "We couldn't delete the account. Try again." };
  await me.db.auth.signOut();
  refreshEverything();
  redirect("/");
}
