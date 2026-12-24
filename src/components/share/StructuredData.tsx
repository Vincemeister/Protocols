import { toScript } from "@/lib/share/structured";

/** Facts about the page for search engines (JSON-LD). Nothing visible. */
export function StructuredData({ data }: { data: Parameters<typeof toScript>[0] }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: toScript(data) }} />;
}
