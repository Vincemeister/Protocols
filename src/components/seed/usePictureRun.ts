"use client";

import { useCallback, useRef, useState } from "react";
import type { NoPictures, PictureAnswer } from "@/lib/seed/picture-answer";

/** What to fetch for a product: its first pictures and its logo (just approved), or more pictures than it has. */
export type Want = "first" | "more";
export interface PictureJob { product: string; name: string; want: Want; /** How many pictures it has now. */ had?: number }
/** Fetches for one product and answers how many it found, or why none. Throws when it could not be asked. */
export type FetchOne = (product: string, want: Want, name: string, had?: number) => Promise<PictureAnswer>;

export interface PictureRun { total: number; done: number; found: number; missing: { name: string; why: NoPictures }[]; running: boolean }

/** How many products are read at once: enough to finish a creator in minutes, few enough to be polite to the shops. */
const AT_ONCE = 4;

/** Products this device has asked for before, and when: what a run left undone is picked up later (`untried`), what failed is not asked again on every visit. */
const TRIED = "fv-pictures-tried";
const AGAIN_AFTER = 7 * 24 * 3600 * 1000;
function tried(): Record<string, number> {
  try {
    const all = JSON.parse(localStorage.getItem(TRIED) ?? "{}") as Record<string, number>;
    return Object.fromEntries(Object.entries(all).filter(([, at]) => Date.now() - at < AGAIN_AFTER));
  } catch {
    return {};
  }
}
export function untried(products: string[]): Set<string> {
  const before = tried();
  return new Set(products.filter((p) => !before[p]));
}
function noteTried(product: string) {
  try { localStorage.setItem(TRIED, JSON.stringify({ ...tried(), [product]: Date.now() })); } catch { /* private window: asked again next time */ }
}

const ask: FetchOne = async (product, want, name, had) => {
  const res = await fetch("/api/curation/pictures", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ product, want, name, had }) });
  if (!res.ok) throw new Error(String(res.status));
  const answer = (await res.json()) as PictureAnswer;
  noteTried(product);
  return answer;
};

/**
 * A question that got no answer (the connection dropped, the server was busy) is asked once more. The first may have been
 * carried out all the same, when only the answer was lost (a laptop going to sleep): `had` lets the server say so.
 */
const askTwice = (fetchOne: FetchOne): FetchOne => (...job) => fetchOne(...job).catch(async () => {
  await new Promise((go) => setTimeout(go, 1500));
  return fetchOne(...job);
});

/**
 * Fetches pictures for many products, a few at a time, while the screen stays
 * usable: more can be added to a run that is under way (each approval does).
 * It lives in the page, so leaving the page stops it; nothing is lost:
 * Published picks up what was never asked for by itself.
 */
export function usePictureRun({ fetchOne = ask, finish }: { fetchOne?: FetchOne; /** Called with every product of the run once it ends. */ finish: (products: string[]) => Promise<void> }) {
  const [run, setRun] = useState<PictureRun | null>(null);
  // A ref holds what must survive re-renders without causing one: the queue and how many are under way.
  const state = useRef({ queue: [] as PictureJob[], active: 0, seen: new Set<string>() });

  const add = useCallback((jobs: PictureJob[]) => {
    const s = state.current;
    if (!s.active) s.seen.clear();
    const fresh = jobs.filter((j) => !s.seen.has(j.product) && s.seen.add(j.product));
    if (!fresh.length) return;
    s.queue.push(...fresh);
    setRun((r) => (r?.running ? { ...r, total: r.total + fresh.length } : { total: fresh.length, done: 0, found: 0, missing: [], running: true }));

    const work = async () => {
      for (let job = s.queue.shift(); job; job = s.queue.shift()) {
        const { product, name, want, had } = job;
        const { found, why } = await askTwice(fetchOne)(product, want, name, had).catch((): PictureAnswer => ({ found: 0, why: "lost" }));
        setRun((r) => r && { ...r, done: r.done + 1, found: r.found + (found ? 1 : 0), missing: found ? r.missing : [...r.missing, { name, why: why ?? "none" }] });
      }
      s.active -= 1;
      if (!s.active) {
        await finish([...s.seen]).catch(() => undefined);
        // Something may have been added while the pages were refreshed.
        if (!s.active) setRun((r) => r && { ...r, running: false });
      }
    };
    // Each worker takes its first job at once, so the queue shrinks as they start.
    while (s.active < AT_ONCE && s.queue.length) {
      s.active += 1;
      void work();
    }
  }, [fetchOne, finish]);

  return { run, add };
}
