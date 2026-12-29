import type { MouseEventHandler, ReactNode } from "react";
import { CodeFrame } from "./CodeFrame";
import { Icon } from "./Icon";
import { Photo } from "./Photo";

export interface ReferralCardProps {
  product: { name: string; image?: string };
  listName?: string;
  code?: string;
  codeLabel?: string;
  sortable?: boolean;
  /** Beyond index.d.ts: a line under the code, about how it stands ("Ends 30 Nov"). */
  note?: ReactNode;
  onEdit?: MouseEventHandler<HTMLElement>;
}

export function ReferralCard({ product, listName, code, codeLabel, sortable, note, onEdit }: ReferralCardProps) {
  return (
    <div className="fv-referral">
      <div className="fv-referral-thumb">
        {product.image ? <Photo src={product.image} widths={[200]} /> : <Icon name="image" />}
      </div>
      <div className="fv-referral-text">
        <div className="fv-name">{product.name}</div>
        {listName ? <div className="fv-meta">{listName}</div> : null}
        {code ? <CodeFrame label={codeLabel || "Code"} code={code} /> : <div className="fv-meta">No code yet</div>}
        {note ? <div className="fv-meta">{note}</div> : null}
      </div>
      <div className="fv-referral-actions">
        <button className="fv-icon-btn" type="button" aria-label="Edit code" onClick={onEdit}>
          <Icon name="pencil" />
        </button>
        {sortable ? (
          <span className="fv-icon-btn fv-grip" aria-hidden="true">
            <Icon name="grip-horizontal" />
          </span>
        ) : null}
      </div>
    </div>
  );
}
