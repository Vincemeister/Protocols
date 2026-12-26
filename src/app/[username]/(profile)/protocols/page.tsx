import { notFound } from "next/navigation";
import { ProtocolRows } from "@/components/public/Protocols";
import { getProfilePage } from "@/lib/data/public";

// A1 · Protocols tab: the creator's routines, each leading to its own page (Vince, 26 Dec 2026). Not in the design.
export default async function ProtocolsTab({ params }: { params: Promise<{ username: string }> }) {
  const page = await getProfilePage((await params).username);
  if (!page) return null;
  if (!page.protocols.length) notFound(); // the tab only exists for creators with a protocol
  return <ProtocolRows protocols={page.protocols} />;
}
