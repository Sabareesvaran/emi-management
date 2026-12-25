"use client";
/* Shared delete flow: show why a record cannot be deleted, otherwise confirm, delete and report. */
import { toast, useConfirm } from "@/components/ui";
import type { Result } from "@/lib/store";

export function useDelete() {
  const confirm = useConfirm();
  return async ({ noun, name, block, run, onDone }: {
    noun: string; // "customer", "product", "area"
    name: string;
    block: string | null; // reason it cannot be deleted
    run: () => Result;
    onDone?: () => void;
  }) => {
    if (block) { toast.error(block); return; }
    const ok = await confirm({ title: `Delete ${noun} ${name}?`, message: `The ${noun} is removed permanently. This cannot be undone.`, confirmText: `Delete ${noun}`, tone: "danger" });
    if (!ok) return;
    const r = run();
    if (r.ok) { toast.success(`${noun[0].toUpperCase()}${noun.slice(1)} ${name} deleted.`); onDone?.(); } else toast.error(r.error);
  };
}
