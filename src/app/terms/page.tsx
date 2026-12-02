import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TextPage } from "@/components/legal/TextPage";
import { TERMS, legalReady } from "@/lib/legal";

export const metadata: Metadata = { title: "Terms" };

// A9 Legal. Not found until the text is approved and src/lib/legal.ts names who runs Favolist.
export default function TermsPage() {
  if (!legalReady) notFound();
  return <TextPage doc={TERMS} />;
}
