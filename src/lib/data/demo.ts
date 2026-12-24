import "server-only";
import demo from "../../../supabase/seed/demo.json";

const ids = new Set(demo.profiles.map((p) => p.id));

/** One of the invented demo profiles. Search engines are never shown their made-up reviews, even once the rest is open to them. */
export const isDemo = (profileId: string) => ids.has(profileId);
