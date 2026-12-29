"use client";

import { useState } from "react";
import { TextField } from "@/components/ui";
import { FieldShell } from "@/components/ui/Field";
import { cx } from "@/components/ui/cx";
import { MAX_CODE, typedAddress, type DealFields as Values } from "@/lib/creator/deal-form";
import "./creator.css";

/**
 * A product's deal: the code or address, what it gives, and (once there is
 * one) the last day it is valid. Used on the details screen and in the
 * referral codes' editor.
 */
export function DealFields({ values, errors, help }: { values?: Values; errors?: Record<string, string>; help?: string }) {
  const [code, setCode] = useState(values?.code ?? "");
  const [benefit, setBenefit] = useState(values?.benefit ?? "");
  const [ends, setEnds] = useState(values?.ends ?? "");
  const what = code.trim();
  const gives = benefit.trim();
  // The address of a deal found in the creator's sources is shown the way one says it, so it counts as one too.
  const shown = !what ? "10% off with VINCE10" : gives ? `${gives} ${typedAddress(what) ? "at" : "with"} ${what}` : `Code ${what}`;
  return (
    <>
      <FieldShell id="code" label="Referral code" optional help={[`Shown as "${shown}" under your review.`, help].filter(Boolean).join(" ")} error={errors?.code}>
        {/* An address that is already there gets the whole width. Not decided while typing: the field would jump. */}
        <div className={cx("creator-pair", (values?.code.length ?? 0) > 14 && "is-stacked")}>
          <input
            className="fv-input creator-code" id="code" name="code" type="text" placeholder="VINCE10" maxLength={MAX_CODE} value={code}
            autoCapitalize="characters" autoComplete="off" spellCheck={false} aria-describedby="code-help" onChange={(e) => setCode(e.target.value)}
          />
          <input
            // What we found in a source may be longer than what one may type; it can always be shortened.
            className="fv-input" name="benefit" type="text" placeholder="10% off" maxLength={Math.max(40, values?.benefit.length ?? 0)} value={benefit}
            aria-label="What the code gives" autoComplete="off" onChange={(e) => setBenefit(e.target.value)}
          />
        </div>
      </FieldShell>
      {what ? (
        <TextField
          id="ends" name="ends" type="date" label="Last day" optional value={ends} onChange={setEnds} error={errors?.ends}
          help={ends ? "The deal leaves your page by itself after this day." : "Only if the deal ends."}
        />
      ) : null}
    </>
  );
}
