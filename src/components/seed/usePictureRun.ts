"use client";

import { useCallback, useRef, useState } from "react";

/** What to fetch for a product: its first pictures and its logo (just approved), or more pictures than it has. */
export type Want = "first" | "more";
export interface PictureJob { product: string; name: string; want: Want }
/** Fetches for one product and answers how many it found. Throws when it could not be asked. */
export type FetchOne = (product: string, want: Want) => Promise<number>;

export interface PictureRun { total: number; done: number; found: number; missing: string[]; running: boolean }

/** How many products are read at once: enough to finish a creator in minutes, few enough to be polite to the shops. */
const AT_ONCE = 4;

const ask: FetchOne = async (product, want) => {
  const res = await fetch("/api/curation/pictures", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ product, want }) });
  if (!res.ok) throw new Error(String(res.status));
  return ((await res.json()) as { found?: number }).found ?? 0;
};

/**
 * Fetches pictures for many products, a few at a time, while the screen stays
 * usable: more can be added to a run that is under way (each approval does).
 * It lives in the page, so leaving the page stops it; nothing is lost, the
 * rest can be fetched from Published at any time.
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
        const { product, name, want } = job;
        const found = await fetchOne(product, want).catch(() => 0);
        setRun((r) => r && { ...r, done: r.done + 1, found: r.found + (found ? 1 : 0), missing: found ? r.missing : [...r.missing, name] });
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
