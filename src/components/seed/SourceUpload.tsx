"use client";

import { useRef, useState, useTransition } from "react";
import { Alert, Button, Select } from "@/components/ui";
import type { IssueAnswer, IssueUpload } from "@/lib/seed/actions";
import type { CuratedProfile, StoredSources } from "@/lib/seed/data";
import { readNewsletter } from "@/lib/seed/newsletter";
import "./curation.css";

/** How many issues go to the server in one request: small enough to count along, large enough to be quick. */
const BATCH = 10;

interface ChosenFile { name: string; issues: number; sections: number }
interface Outcome { stored: number; sections: number; passages: number; kept: string[] }

/**
 * C18, third tab: sources. An admin chooses the Markdown files of a
 * newsletter export; the browser reads them into issues and sections
 * (src/lib/seed/newsletter.ts) and sends them to be stored, a few at a time.
 * Every issue is kept whole and private. Products already taken from an issue
 * get their whole section as the passage, so the text reaches the database
 * from the file itself and is never typed in by anyone.
 *
 * Built from the system's components on the form-page template, like the rest
 * of the curation screen. `store` and `finish` are Server Actions.
 */
export function SourceUpload({ profiles, stored, store, finish }: {
  profiles: CuratedProfile[]; stored: StoredSources[];
  store: (profile: string, issues: IssueUpload[]) => Promise<IssueAnswer[]>; finish: () => Promise<void>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [profile, setProfile] = useState(profiles[0]?.id ?? "");
  const [files, setFiles] = useState<ChosenFile[]>([]);
  const [issues, setIssues] = useState<IssueUpload[]>([]);
  const [unread, setUnread] = useState<string[]>([]);
  const [progress, setProgress] = useState(0);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [running, startRun] = useTransition();

  // Reading happens here, in the browser: File.text() gives the file's own text, and the reader is a plain function.
  async function choose(chosen: FileList | null) {
    if (!chosen?.length) return;
    const read = await Promise.all([...chosen].map(async (file) => ({ name: file.name, ...readNewsletter(await file.text()) })));
    // The same issue in two files counts once; the later file wins.
    const byId = new Map<string, IssueUpload>();
    for (const file of read) for (const issue of file.issues) byId.set(issue.externalId, issue);
    setFiles(read.map((f) => ({ name: f.name, issues: f.issues.length, sections: f.issues.reduce((n, i) => n + i.sections.length, 0) })));
    setIssues([...byId.values()]);
    setUnread(read.flatMap((f) => (f.issues.length ? f.skipped : [`${f.name}: no issues found. Each issue needs a "## date — name — title" heading.`])));
    setOutcome(null);
    setProgress(0);
  }

  function storeAll() {
    if (!profile || !issues.length) return;
    setProgress(0);
    startRun(async () => {
      const result: Outcome = { stored: 0, sections: 0, passages: 0, kept: [] };
      for (let at = 0; at < issues.length; at += BATCH) {
        const batch = issues.slice(at, at + BATCH);
        const answers = await store(profile, batch).catch(() => [] as IssueAnswer[]);
        for (const issue of batch) {
          const answer = answers.find((a) => a.externalId === issue.externalId);
          if (answer?.stored) {
            result.stored += 1;
            result.sections += answer.sections ?? 0;
            result.passages += answer.passages ?? 0;
          } else {
            result.kept.push(`${issue.externalId}: ${answer?.reason ?? "it could not be saved"}`);
          }
        }
        setProgress(Math.min(at + BATCH, issues.length));
      }
      await finish().catch(() => undefined);
      setOutcome(result);
    });
  }

  if (!profiles.length) {
    return <div className="curation"><div className="curation-item"><Alert message="There is no curated profile to store sources for yet." /></div></div>;
  }
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  return (
    <div className="curation">
      <section className="curation-item">
        <div>
          <div className="fv-overline">Newsletter export</div>
          <h2 className="heading-6">Add issues from a file</h2>
        </div>
        <p className="body-sm curation-note">
          Choose the Markdown files of an export, one or several. Each issue is stored whole and kept private. Products already found in an issue get their whole section as the passage.
        </p>
        {profiles.length > 1 ? (
          <Select id="source-profile" label="Creator" value={profile} onChange={setProfile} options={profiles.map((p) => ({ value: p.id, label: `${p.creator} (@${p.username})` }))} />
        ) : null}
        <div className="curation-actions">
          <Button label={files.length ? "Choose other files" : "Choose files"} onClick={() => input.current?.click()} disabled={running} />
          {/* The browser's own file field, kept out of sight: the button above opens it. */}
          <input ref={input} type="file" accept=".md,.markdown,.txt,text/markdown,text/plain" multiple hidden onChange={(e) => { void choose(e.target.files); e.target.value = ""; }} />
        </div>
        {files.length ? (
          <div className="curation-files caption">
            {files.map((f) => <span key={f.name}>{f.name} · {count(f.issues, "issue", "issues")}, {count(f.sections, "section", "sections")}</span>)}
          </div>
        ) : null}
        {unread.length ? <Alert tone="warning" message={`Not read: ${unread.join(" · ")}`} /> : null}
        {issues.length && !outcome ? (
          <div className="curation-actions">
            <Button variant="primary" label={running ? `Storing ${Math.min(progress + BATCH, issues.length)} of ${issues.length}` : `Store ${count(issues.length, "issue", "issues")}`} onClick={storeAll} disabled={running} />
          </div>
        ) : null}
        {outcome?.stored ? (
          <Alert
            tone="success"
            message={`Stored ${count(outcome.stored, "issue", "issues")} with ${count(outcome.sections, "section", "sections")}.${outcome.passages ? ` ${count(outcome.passages, "product now has", "products now have")} the whole section as ${outcome.passages === 1 ? "its" : "their"} passage. To show it, open Published and use the whole passage for all.` : ""}`}
          />
        ) : null}
        {outcome?.kept.length ? <Alert tone="warning" message={`${count(outcome.kept.length, "issue", "issues")} left as ${outcome.kept.length === 1 ? "it was" : "they were"}: ${outcome.kept.slice(0, 8).join(" · ")}${outcome.kept.length > 8 ? " …" : ""}`} /> : null}
      </section>
      <section className="curation-item">
        <div className="fv-overline">Stored so far</div>
        {stored.map((s) => (
          <p key={s.profileId} className="body-sm">
            @{s.username} · {s.sources ? `${count(s.sources, "source", "sources")}${s.first && s.last ? `, ${s.first} to ${s.last}` : ""} · ${s.withSections} with whole sections` : "nothing yet"}
          </p>
        ))}
      </section>
    </div>
  );
}
