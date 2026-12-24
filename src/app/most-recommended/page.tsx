import type { Metadata } from "next";
import { MostRecommendedScreen } from "@/components/discover/MostRecommended";

export const metadata: Metadata = {
  title: "Most recommended products",
  description: "The products more than one creator recommends, in their own words.",
  alternates: { canonical: "/most-recommended" },
};

export default function Page() {
  return <MostRecommendedScreen kind="all" />;
}
