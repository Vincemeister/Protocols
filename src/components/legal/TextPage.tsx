import Link from "next/link";
import { Alert, Button, Mark } from "@/components/ui";
import { APP_NAME } from "@/lib/config";
import type { LegalDoc } from "@/lib/legal";
import "./text-page.css";

/**
 * A9 Legal: one template for long text to read. The landing page's header,
 * then a single column at the content width: title, when it was last
 * updated, and sections of paragraphs and lists.
 *
 * `draft` puts a notice on top; it is set on /dev/screens, where the drafts
 * can be read before they are published.
 */
export function TextPage({ doc, draft }: { doc: LegalDoc; draft?: boolean }) {
  return (
    <div className="text-page">
      <div className="text-page-inner">
        <header className="text-page-head">
          <Link href="/" className="text-page-brand">
            <span className="fv-mark-box"><Mark /></span>
            <span>{APP_NAME}</span>
          </Link>
          <Button variant="tertiary" href="/sign-in" label="Sign in" />
        </header>
        <main className="text-page-body">
          {draft ? <Alert tone="warning" title="Draft, not published" message="Written from what the app does; not yet read by Vini or by a lawyer. The bracketed parts are still to fill in." /> : null}
          <div className="text-page-title">
            <h1 className="heading-1">{doc.title}</h1>
            <p className="caption text-page-muted">Last updated {doc.updated}</p>
          </div>
          {doc.intro.map((p) => <p key={p} className="body-lg">{p}</p>)}
          {doc.sections.map((section) => (
            <section key={section.heading} className="text-page-section">
              <h2 className="heading-5">{section.heading}</h2>
              {section.body.map((block, i) =>
                typeof block === "string"
                  ? <p key={i} className="body text-page-muted">{block}</p>
                  : <ul key={i} className="body text-page-muted">{block.map((item) => <li key={item}>{item}</li>)}</ul>,
              )}
            </section>
          ))}
          <nav aria-label="Legal" className="text-page-foot body-sm">
            <Link href="/terms">Terms</Link>
            <Link href="/privacy">Privacy</Link>
            <Link href="/">{APP_NAME}</Link>
          </nav>
        </main>
      </div>
    </div>
  );
}
