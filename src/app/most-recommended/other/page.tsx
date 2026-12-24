import type { Metadata } from "next";
import { MostRecommendedScreen } from "@/components/discover/MostRecommended";

export const metadata: Metadata = {
  title: "Most recommended products, books aside",
  description: "Everything but books that more than one creator recommends, in their own words.",
  alternates: { canonical: "/most-recommended/other" },
};

export default function Page() {
  return <MostRecommendedScreen kind="other" />;
}
