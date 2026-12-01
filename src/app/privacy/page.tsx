import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TextPage } from "@/components/legal/TextPage";
import { PRIVACY, legalReady } from "@/lib/legal";

export const metadata: Metadata = { title: "Privacy" };

// A9 Legal. Not found until the text is approved and src/lib/legal.ts names who runs Favolist.
export default function PrivacyPage() {
  if (!legalReady) notFound();
  return <TextPage doc={PRIVACY} />;
}
