import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppFrame } from "@/components/frame/AppFrame";
import { ForViewer } from "@/components/frame/ForViewer";
import { SectionHead } from "@/components/discover/MostRecommended";
import { ProtocolRows, ProtocolSteps, ProtocolWords, protocolFacts } from "@/components/public/Protocols";
import { SourceLine } from "@/components/public/SourceLine";
import { StructuredData } from "@/components/share/StructuredData";
import { FollowSmall, ShareIcon } from "@/components/social/controls";
import { Avatar, TopBar } from "@/components/ui";
import { isDemo } from "@/lib/data/demo";
import { SAMPLE, getProtocolPage } from "@/lib/data/public";
import { pageMeta } from "@/lib/share/meta";
import { siteUrl } from "@/lib/share/site";
import { protocolData } from "@/lib/share/structured";
import { protocolDescription } from "@/lib/share/text";

type Params = Promise<{ username: string; protocol: string }>;

// Only the sample is built ahead (see SAMPLE); every protocol page is built on its first visit and kept.
export function generateStaticParams() {
  return [{ username: SAMPLE, protocol: SAMPLE }];
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { username, protocol: slug } = await params;
  const page = await getProtocolPage(username, slug);
  if (!page) return { title: "Not found" };
  const { profile, protocol } = page;
  return pageMeta({
    title: `${protocol.name}, a protocol by ${profile.name}`,
    description: protocolDescription({ name: protocol.name, owner: profile.name, steps: protocol.steps.map((s) => s.title) }),
    path: protocol.href, type: "article", hidden: isDemo(profile.id),
  });
}

// One protocol: what a creator does, step by step, in their own words, with the products they use for a step beside it.
export default async function ProtocolPage({ params }: { params: Params }) {
  const { username, protocol: slug } = await params;
  const page = await getProtocolPage(username, slug);
  if (!page) notFound();
  const { profile, protocol, others } = page;
  const profileHref = `/${profile.username}`;
  const tabHref = `${profileHref}/protocols`;

  return (
    <AppFrame except={profile.username}>
      <StructuredData data={protocolData(page, siteUrl())} />
      <TopBar
        title="Protocols" titleHref={tabHref} backHref={tabHref} backLabel="Back"
        trailing={<ShareIcon title={`${protocol.name}, a protocol by ${profile.name}`} label="Share protocol" />}
      />
      <div className="protocol-head">
        <h2 className="heading-3">{protocol.name}</h2>
        <div className="app-row">
          <Link className="card-photo-link" href={profileHref} tabIndex={-1} aria-hidden="true"><Avatar name={profile.name} src={profile.avatar} size={40} /></Link>
          <div className="app-row-text">
            <Link href={profileHref} className="body-sm app-strong quiet-link is-block">{profile.name}</Link>
            <div className="caption app-muted">{protocolFacts(protocol)} · Edited {protocol.edited.replace(/ /g, "\u00a0")}</div>
          </div>
          <ForViewer>
            {(viewer) => (viewer?.profile?.id === profile.id ? null : <FollowSmall profileId={profile.id} following={!!viewer?.following.has(profile.id)} />)}
          </ForViewer>
        </div>
        {protocol.intro ? <ProtocolWords text={protocol.intro} /> : null}
        <SourceLine source={protocol.source} />
      </div>
      <ProtocolSteps steps={protocol.steps} />
      {protocol.outro ? <div className="protocol-outro"><ProtocolWords text={protocol.outro} /></div> : null}
      <div className="protocol-foot caption app-muted">
        <p>This is what {profile.name} does. It is not medical advice.</p>
        {profile.curated ? (
          <>
            {protocol.products.length ? <p>Favolist placed the products beside the steps, from what {profile.name} recommends. The source may not name them.</p> : null}
            <p className="profile-curated">
              Steps quoted by Favolist from what {profile.name} has said in public. <Link href={`/claim/${profile.username}/changes`}>Ask for changes</Link>
            </p>
          </>
        ) : null}
      </div>
      {others.length ? (
        <section className="more">
          <SectionHead title={`More protocols by ${profile.name}`} href={tabHref} all={`See all protocols by ${profile.name}`} />
          <ProtocolRows protocols={others.slice(0, 3)} />
        </section>
      ) : null}
    </AppFrame>
  );
}
