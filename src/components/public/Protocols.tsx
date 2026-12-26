import Link from "next/link";
import { Badge, Icon, Photo } from "@/components/ui";
import type { PublicProtocol, StepProduct } from "@/lib/data/public";
import { plural } from "@/lib/format";
import { ReviewWords } from "./ReviewText";
import "./protocols.css";

// A creator's protocols: the rows of the tab, and the steps of one. Not in the
// design system: its type, hairlines and product pictures, nothing new. Give
// both a README at the system's next re-export.

const Picture = ({ product, eager }: { product: StepProduct; eager?: boolean }) => (
  <span className="fv-product-image">{product.image ? <Photo src={product.image} widths={[200]} eager={eager} /> : <Icon name="image" />}</span>
);

/** "6 steps · 5 products" */
export const protocolFacts = (p: PublicProtocol) =>
  [plural(p.steps.length, "step"), ...(p.products.length ? [plural(p.products.length, "product")] : [])].join(" · ");

/** The tab: each protocol with what it is, the creator's first words on it, and its products as small pictures. */
export function ProtocolRows({ protocols }: { protocols: PublicProtocol[] }) {
  return (
    <ul className="protocol-rows">
      {protocols.map((p) => (
        <li key={p.id} className="protocol-row">
          <Link className="protocol-row-text" href={p.href}>
            <span className="heading-5 protocol-name">{p.name}</span>
            <span className="caption app-muted">
              {protocolFacts(p)}{p.source ? ` · from ${p.source.title}${p.source.date ? `, ${p.source.date.replace(/ /g, "\u00a0")}` : ""}` : ""}
            </span>
            {p.intro ? <span className="fv-product-review protocol-words">{p.intro.split(/\n\s*\n/)[0]}</span> : null}
          </Link>
          {p.products.length ? (
            // The same way in as the text above: one stop for the keyboard, not two.
            <Link className="protocol-pictures" href={p.href} tabIndex={-1} aria-hidden="true">
              {p.products.slice(0, 5).map((x) => <Picture key={x.id} product={x} />)}
            </Link>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** The creator's words: a blank line starts a paragraph, lines that open with "- " are a list. */
export function ProtocolWords({ text }: { text: string }) {
  return (
    <div className="protocol-words fv-product-review">
      {text.split(/\n\s*\n/).filter((block) => block.trim()).map((block, i) => {
        const lines = block.split("\n");
        return lines.every((line) => line.startsWith("- "))
          ? <ul key={i}>{lines.map((line, j) => <li key={j}><ReviewWords text={line.slice(2)} /></li>)}</ul>
          : <p key={i}><ReviewWords text={block} /></p>;
      })}
    </div>
  );
}

/** One protocol: numbered steps in the creator's order, each with the products they use for it. */
export function ProtocolSteps({ steps }: { steps: PublicProtocol["steps"] }) {
  return (
    <ol className="protocol-steps">
      {steps.map((step, i) => (
        <li key={step.id}>
          <span className="heading-6 protocol-number" aria-hidden="true">{i + 1}</span>
          <div className="protocol-step">
            <h3 className="heading-6">{step.title}</h3>
            {step.body ? <ProtocolWords text={step.body} /> : null}
            {step.products.length ? (
              <ul className="protocol-products">
                {step.products.map((p) => (
                  <li key={p.id}>
                    <Link className="protocol-product" href={p.href}>
                      <Picture product={p} />
                      <span className="app-row-text">
                        <span className="body-sm app-strong protocol-product-name">{p.name}</span>
                        {p.sponsored ? <Badge label="Sponsored" /> : null}
                      </span>
                      <Icon name="chevron-right" size="sm" />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </li>
      ))}
    </ol>
  );
}
