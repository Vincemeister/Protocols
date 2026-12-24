import type { Metadata } from "next";
import { MostRecommendedScreen } from "@/components/discover/MostRecommended";
import { pageMeta } from "@/lib/share/meta";

export const metadata: Metadata = pageMeta({
  title: "Most recommended products, books aside",
  description: "Everything but books that more than one creator recommends, in their own words.",
  path: "/most-recommended/other",
});

export default function Page() {
  return <MostRecommendedScreen kind="other" />;
}
