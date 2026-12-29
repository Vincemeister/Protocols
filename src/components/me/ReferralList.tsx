"use client";

import { useActionState, useState } from "react";
import { DealFields } from "@/components/creator/DealFields";
import { Alert, Badge, EmptyState, ReferralCard } from "@/components/ui";
import { saveCode, type SavedState } from "@/lib/me/actions";
import type { MyReferral } from "@/lib/me/data";
import type { DealNote } from "@/lib/me/deal-note";
import { Modal } from "./Modal";

/** C10 Referrals: every product with its code or deal, how it stands, and a pencil to set, change or confirm it. */
export function ReferralList({ items }: { items: MyReferral[] }) {
  const [editing, setEditing] = useState<MyReferral | null>(null);
  if (!items.length) {
    return <EmptyState icon="link" title="No products yet" message="Codes belong to products. Add one and its code shows up here." action={{ label: "Add a product", href: "/create" }} />;
  }
  return (
    <div className="me-list">
      {items.map((r) => (
        <ReferralCard
          key={r.productId} product={{ name: r.name, image: r.image }} listName={r.reviewed ? r.listName : `${r.listName} · needs a review`}
          code={r.deal.code || undefined} codeLabel={r.label} note={r.note ? <Note note={r.note} /> : undefined} onEdit={() => setEditing(r)}
        />
      ))}
      {editing ? <CodeEditor key={editing.productId} item={editing} onClose={() => setEditing(null)} /> : null}
    </div>
  );
}

/** What the creator should know about the deal: why visitors don't see it, or what the weekly check came across. */
function Note({ note }: { note: DealNote }) {
  return (
    <>
      {note.state ? <><Badge label={note.state === "off" ? "Not on your page" : "Take a look"} tone={note.state === "off" ? "danger" : "warning"} />{" "}</> : null}
      {note.text}
      {note.href ? <>{" "}<a href={note.href} target="_blank" rel="noopener">Where you said it</a></> : null}
    </>
  );
}

function CodeEditor({ item, onClose }: { item: MyReferral; onClose: () => void }) {
  const [state, submit, pending] = useActionState<SavedState, FormData>(async (prev, form) => {
    const next = await saveCode(prev, form);
    if (next.saved) onClose(); // the list re-renders with the new code
    return next;
  }, {});
  const formId = `code-${item.productId}`;
  return (
    <Modal
      title={item.deal.code ? "Edit code" : "Add a code"} onClose={onClose}
      body={
        <form id={formId} action={submit}>
          <input type="hidden" name="product" value={item.productId} />
          <p className="body-sm me-muted">{item.name}</p>
          {state.error ? <Alert tone="danger" message={state.error} /> : null}
          {item.note?.state ? <Alert tone="warning" message={item.note.text} /> : null}
          <DealFields values={item.deal} errors={state.fields} help={item.deal.code ? "Leave the code empty to remove it." : undefined} />
        </form>
      }
      actions={[
        { label: "Cancel", variant: "tertiary", onClick: onClose },
        // The button sits in the dialog's footer, outside the form: clicking it submits the form by its id.
        { label: pending ? "Saving…" : "Save code", variant: "primary", disabled: pending, onClick: () => (document.getElementById(formId) as HTMLFormElement | null)?.requestSubmit() },
      ]}
    />
  );
}
