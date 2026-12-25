"use client";
/* Number box bound to a number. Keeps what was typed as text, so clearing the box and typing 17
   shows "17" (not "017"), and an empty box simply means 0 to the caller. */
import { useState, type InputHTMLAttributes } from "react";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> & { value: number; onChange: (v: number) => void };

export function NumInput({ value, onChange, ...rest }: Props) {
  const [text, setText] = useState(String(value));
  const [seen, setSeen] = useState(value);
  // the value was changed from outside (e.g. a plan was picked) → show it
  if (value !== seen) { setSeen(value); if (Number(text || 0) !== value) setText(String(value)); }
  return (
    <input {...rest} type="number" value={text}
      onChange={(e) => {
        const raw = e.target.value.replace(/^0+(?=\d)/, ""); // drop leading zeros
        const n = raw === "" ? 0 : Number(raw);
        setText(raw); setSeen(n); onChange(n);
      }} />
  );
}
