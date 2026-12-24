import { BrandChip, Select, type BrandBadge } from "@/components/ui";
import { chipOf } from "@/lib/shop-mark";
import type { CurationList } from "@/lib/seed/data";

// Small pieces the Waiting and Published screens share.

/** The passage a shortened review is taken from, for copying more of it back in. Never shown publicly. */
export function Passage({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <div className="curation-passage">
      <div className="fv-overline">The whole passage</div>
      {text.split(/\n\s*\n/).filter(Boolean).map((paragraph, i) => <p key={i} className="body-sm">{paragraph}</p>)}
    </div>
  );
}

/** The chip as the public page will show it: a book shows its shop's mark or nothing, never the author. */
export function Chip({ brand, logo, badge, url, list }: { brand?: string; logo?: string; badge?: BrandBadge; url?: string; list?: string }) {
  const chip = chipOf({ brand, logo, url }, list);
  return chip.name || chip.mark ? <BrandChip name={chip.name ?? ""} logo={logo} badge={badge} mark={chip.mark} /> : null;
}

/** "All lists 72", then each list that has something, with how much. */
export function ListFilter({ id, lists, countOf, value, onChange }: { id: string; lists: CurationList[]; countOf: (list: string) => number; value: string; onChange: (list: string) => void }) {
  const used = lists.map((l) => ({ ...l, n: countOf(l.id) })).filter((l) => l.n);
  return <Select id={id} label="List" value={value} onChange={onChange} options={[{ value: "", label: "All lists" }, ...used.map((l) => ({ value: l.id, label: `${l.name} (${l.n})` }))]} />;
}

/** Every word typed must be somewhere in the text. */
export function matches(typed: string, ...text: (string | undefined)[]) {
  const all = text.filter(Boolean).join(" ").toLowerCase();
  return typed.toLowerCase().split(/\s+/).filter(Boolean).every((word) => all.includes(word));
}
