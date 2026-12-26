"use client";

import { useEffect, useId, useRef } from "react";
import { FieldShell, type FieldProps } from "./Field";
import { Icon } from "./Icon";
import { useSyncedState } from "./useSyncedState";

export interface SelectProps extends FieldProps {
  options: { value: string; label: string }[];
  value?: string;
  onChange?: (value: string) => void;
}

export function Select({ options, value, onChange, ...field }: SelectProps) {
  const auto = useId();
  const id = field.id || auto;
  // As in Choice: React resets a form after its action, and a select goes back to the option marked as its
  // default. Marking the present choice keeps it when the form comes back with an error.
  const select = useRef<HTMLSelectElement>(null);
  const [current, setCurrent] = useSyncedState(value);
  useEffect(() => {
    if (current === undefined) return;
    for (const option of select.current?.options ?? []) option.defaultSelected = option.value === current;
  }, [current, options]);
  return (
    <FieldShell {...field} id={id}>
      <div className="fv-select-wrap">
        <select
          ref={select}
          className="fv-select"
          id={id}
          name={field.name}
          defaultValue={value}
          disabled={field.disabled}
          onChange={(e) => {
            setCurrent(e.target.value);
            onChange?.(e.target.value);
          }}
        >
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <Icon name="chevron-down" />
      </div>
    </FieldShell>
  );
}
