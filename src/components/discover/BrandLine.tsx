import Link from "next/link";
import "./discover.css";

export interface BrandLineData { href: string; text: string }

/** "Eight Sleep is recommended by 7 creators, 5 of them sponsored": on a card and the product page, leading to the brand's page. */
export function BrandLine({ line }: { line: BrandLineData }) {
  return <Link className="also-line caption" href={line.href}>{line.text}</Link>;
}
