import type { Metadata } from "next";
import { MostRecommendedScreen } from "@/components/discover/MostRecommended";
import { pageMeta } from "@/lib/share/meta";

export const metadata: Metadata = pageMeta({
  title: "Most recommended books",
  description: "The books more than one creator recommends, in their own words.",
  path: "/most-recommended/books",
});

export default function Page() {
  return <MostRecommendedScreen kind="books" />;
}
