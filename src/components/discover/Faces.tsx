import { Avatar } from "@/components/ui";

/**
 * Several creators at a glance: their avatars, overlapping, each with a ring
 * in the page's own colour. Decoration beside a line that names them, so
 * screen readers skip it. Not in the design system: give it a README at the
 * next re-export.
 */
export function Faces({ people, max = 4 }: { people: { username: string; name: string; avatar?: string }[]; max?: number }) {
  return (
    <span className="faces" aria-hidden="true">
      {people.slice(0, max).map((p) => <Avatar key={p.username} name={p.name} src={p.avatar} size={24} />)}
    </span>
  );
}
