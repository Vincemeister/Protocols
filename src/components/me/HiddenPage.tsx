import { notFound } from "next/navigation";
import { AppFrame } from "@/components/frame/AppFrame";
import { Button, EmptyState, TopBar } from "@/components/ui";
import { getViewer } from "@/lib/viewer";

/**
 * At an address with no public page: its owner reads that the page is hidden
 * and how to show it again; anyone else gets "Nothing here", so a hidden page
 * looks the same as one that never existed. Reads the session: keep it behind
 * <Suspense>.
 */
export async function HiddenPage({ username }: { username: string }) {
  const viewer = await getViewer();
  if (viewer?.profile?.username.toLowerCase() !== username.toLowerCase()) notFound();
  return (
    <AppFrame except={viewer.profile.username} current="Profile">
      <div className="app-mobile-only"><TopBar brand /></div>
      <div className="owner-bar">
        <Button variant="tertiary" size="sm" icon="plus" href="/create" label="Add a product" />
        <Button variant="tertiary" size="sm" icon="list" href="/lists" label="Your lists" />
        <Button variant="tertiary" size="sm" icon="settings" href="/settings" label="Settings" />
      </div>
      <EmptyState
        icon="user" title="Your page is hidden" message="Nobody else can see it, or your lists and products. Show it again whenever you like."
        action={{ label: "Show my page", href: "/settings/privacy" }}
      />
    </AppFrame>
  );
}
