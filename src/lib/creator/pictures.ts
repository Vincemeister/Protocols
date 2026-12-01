// A product's pictures: how many, and which addresses may be saved as one.
// Pure, so the rules are unit-tested (tests/pictures.test.ts).

/** "Many" without letting one product weigh a page down. */
export const MAX_PICTURES = 20;

/** Where a creator's own uploads live in storage: …/storage/v1/object/public/images/<their auth id>/… */
export function ownFolder(supabaseUrl: string, uid: string) {
  return `${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/public/images/${uid}/`;
}

/**
 * The pictures a save may keep, in the order sent: only files in the
 * creator's own storage folder, or ones the product already had (a curated
 * product's pictures may live elsewhere). Anything else is dropped, so a
 * product can never be made to point at someone else's server or files.
 */
export function allowedPictures(sent: string[], folder: string, already: string[] = []) {
  const kept: string[] = [];
  for (const url of sent) {
    const ok = (url.startsWith(folder) && !url.slice(folder.length).includes("/") && !url.includes("..")) || already.includes(url);
    if (ok && !kept.includes(url)) kept.push(url);
    if (kept.length === MAX_PICTURES) break;
  }
  return kept;
}

/**
 * Where the given pictures sit in the "images" bucket ("<auth id>/<file>"),
 * for removing them when their product goes. Only files in the creator's own
 * folder: anything else (a demo cover, a curated product's picture) is not
 * theirs to remove and is left out.
 */
export function ownImagePaths(urls: (string | null | undefined)[], folder: string, uid: string) {
  const paths = new Set<string>();
  for (const url of urls) {
    if (!url || !url.startsWith(folder) || url.includes("..")) continue;
    const file = url.slice(folder.length).split(/[?#]/)[0];
    if (file && !file.includes("/")) paths.add(`${uid}/${file}`);
  }
  return [...paths];
}
