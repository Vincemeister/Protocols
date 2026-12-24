"use client";

import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from "react";
import { IconToggle } from "./controls";

// What the person looking has liked and saved, for a whole feed of cards at
// once. Each card used to ask for itself, which put hundreds of "still
// loading" holes in a long page and sent every heart twice; now one component
// brings the answer (MarksFor) and the hearts read it here.

interface Marks { liked: ReadonlySet<string>; saved: ReadonlySet<string> }
const NONE: Marks = { liked: new Set(), saved: new Set() };
const MarksContext = createContext<{ marks: Marks; set: (marks: Marks) => void }>({ marks: NONE, set: () => {} });

export function MarksProvider({ children }: { children: ReactNode }) {
  const [marks, set] = useState(NONE);
  return <MarksContext.Provider value={{ marks, set }}>{children}</MarksContext.Provider>;
}

/** Rendered once the session is known (inside ForViewer): draws nothing, hands the marks to the cards before the next paint. */
export function MarksFor({ liked, saved }: { liked: string[]; saved: string[] }) {
  const { set } = useContext(MarksContext);
  const l = liked.join(), s = saved.join();
  useLayoutEffect(() => {
    set({ liked: new Set(l.split(",")), saved: new Set(s.split(",")) });
    return () => set(NONE);
  }, [l, s, set]);
  return null;
}

/** The heart and the bookmark of a product card. */
export function CardMarks({ id, likes }: { id: string; likes: number }) {
  const { marks } = useContext(MarksContext);
  return (
    <>
      <IconToggle icon="heart" label="Like" target={{ like: id }} on={marks.liked.has(id)} count={likes} />
      <IconToggle icon="bookmark" label="Save" target={{ saveProduct: id }} on={marks.saved.has(id)} />
    </>
  );
}
