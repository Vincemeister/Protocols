import type { Metadata } from "next";
import { MostRecommendedScreen } from "@/components/discover/MostRecommended";

export const metadata: Metadata = {
  title: "Most recommended books",
  description: "The books more than one creator recommends, in their own words.",
  alternates: { canonical: "/most-recommended/books" },
};

export default function Page() {
  return <MostRecommendedScreen kind="books" />;
}
