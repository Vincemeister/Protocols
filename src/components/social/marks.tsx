"use client";

import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from "react";
import { IconToggle } from "./controls";

// What the person looking has saved, for a whole feed of cards at
// once. Each card used to ask for itself, which put hundreds of "still
// loading" holes in a long page and sent every bookmark twice; now one component
// brings the answer (MarksFor) and the bookmarks read it here.

type Saved = ReadonlySet<string>;
const NONE: Saved = new Set();
const MarksContext = createContext<{ saved: Saved; set: (saved: Saved) => void }>({ saved: NONE, set: () => {} });

export function MarksProvider({ children }: { children: ReactNode }) {
  const [saved, set] = useState(NONE);
  return <MarksContext.Provider value={{ saved, set }}>{children}</MarksContext.Provider>;
}

/** Rendered once the session is known (inside ForViewer): draws nothing, hands the marks to the cards before the next paint. */
export function MarksFor({ saved }: { saved: string[] }) {
  const { set } = useContext(MarksContext);
  const s = saved.join();
  useLayoutEffect(() => {
    set(new Set(s.split(",")));
    return () => set(NONE);
  }, [s, set]);
  return null;
}

/** The bookmark of a product card. */
export function CardMarks({ id }: { id: string }) {
  const { saved } = useContext(MarksContext);
  return <IconToggle icon="bookmark" label="Save" target={{ saveProduct: id }} on={saved.has(id)} />;
}
