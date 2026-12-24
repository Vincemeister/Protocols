import type { Metadata } from "next";
import { MostRecommendedScreen } from "@/components/discover/MostRecommended";
import { pageMeta } from "@/lib/share/meta";

export const metadata: Metadata = pageMeta({
  title: "Most recommended products",
  description: "The products more than one creator recommends, in their own words.",
  path: "/most-recommended",
});

export default function Page() {
  return <MostRecommendedScreen kind="all" />;
}
