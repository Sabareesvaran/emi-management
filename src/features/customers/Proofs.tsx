"use client";
import { useEffect, useState } from "react";
import { Download, Eye, FileImage, ImagePlus, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { getFile } from "@/lib/files";
import { compressImage, fileSize, TOO_BIG, TOO_BIG_MSG } from "@/lib/image";
import { PROOF_TYPES, type CustomerProof } from "@/lib/types";
import { cx, fmtDate } from "@/lib/utils";
import { Button, Modal, toast } from "@/components/ui";

export const MAX_PROOFS = 3;

/** Object URL for a stored file (or a fresh blob), revoked automatically. */
export function useFileUrl(fileId?: string, blob?: Blob) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let u: string | null = null, live = true;
    const show = (b?: Blob) => { if (live && b) { u = URL.createObjectURL(b); setUrl(u); } };
    if (blob) show(blob); else if (fileId) getFile(fileId).then(show).catch(() => undefined);
    return () => { live = false; if (u) URL.revokeObjectURL(u); setUrl(null); };
  }, [fileId, blob]);
  return url;
}

/** One proof slot in the form: either already stored (fileId) or newly picked (blob, saved on submit). */
export interface ProofSlot { type: string; fileId?: string; blob?: Blob; size?: number; uploadedAt?: string }
export const slotsFrom = (proofs?: CustomerProof[]): ProofSlot[] =>
  Array.from({ length: MAX_PROOFS }, (_, i) => (proofs?.[i] ? { ...proofs[i] } : { type: "" }));

export function ProofUploads({ slots, onChange, errors }: { slots: ProofSlot[]; onChange: (s: ProofSlot[]) => void; errors?: Record<number, string> }) {
  const [busy, setBusy] = useState<number | null>(null);
  const [view, setView] = useState<number | null>(null);
  const upd = (i: number, p: Partial<ProofSlot>) => onChange(slots.map((s, j) => (j === i ? { ...s, ...p } : s)));

  const pick = async (i: number, file?: File) => {
    if (!file) return;
    if (file.size > TOO_BIG) { toast.error(TOO_BIG_MSG); return; }
    setBusy(i);
    try {
      const { blob } = await compressImage(file);
      upd(i, { blob, fileId: undefined, size: blob.size, uploadedAt: undefined, type: slots[i].type || defaultType(slots) });
      if (blob.size < file.size * 0.9) toast.success(`Proof ${i + 1} compressed from ${fileSize(file.size)} to ${fileSize(blob.size)}.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "This image could not be used.");
    } finally { setBusy(null); }
  };

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        {slots.map((s, i) => (
          <ProofCard key={i} n={i + 1} slot={s} busy={busy === i} error={errors?.[i]}
            onType={(type) => upd(i, { type })} onPick={(f) => pick(i, f)} onView={() => setView(i)}
            onRemove={() => upd(i, { fileId: undefined, blob: undefined, size: undefined, uploadedAt: undefined, type: "" })} />
        ))}
      </div>
      <p className="mt-2 text-xs text-slate-500">Optional · JPG or PNG photos of any size – large images are compressed automatically to about 350 KB.</p>
      {view !== null && <ProofViewer title={`Proof ${view + 1}${slots[view].type ? ` · ${slots[view].type}` : ""}`} fileId={slots[view].fileId} blob={slots[view].blob} onClose={() => setView(null)} />}
    </>
  );
}

const defaultType = (slots: ProofSlot[]) => PROOF_TYPES.find((t) => !slots.some((s) => s.type === t) && t !== "Other") || "Other";

function ProofCard({ n, slot, busy, error, onType, onPick, onView, onRemove }: {
  n: number; slot: ProofSlot; busy: boolean; error?: string;
  onType: (t: string) => void; onPick: (f?: File) => void; onView: () => void; onRemove: () => void;
}) {
  const url = useFileUrl(slot.fileId, slot.blob);
  const has = !!(slot.fileId || slot.blob);
  return (
    <div className={cx("rounded-xl border p-2.5", error ? "border-red-300" : "border-slate-200")}>
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-600">Proof {n}</span>
        {has && slot.size ? <span className="text-[11px] text-slate-400">{fileSize(slot.size)}</span> : null}
      </div>
      {has ? (
        <button type="button" onClick={onView} className="group relative flex h-28 w-full items-center justify-center overflow-hidden rounded-lg bg-slate-100" title="View">
          {url ? <img src={url} alt={`Proof ${n}`} className="h-full w-full object-cover" /> : <Loader2 size={18} className="animate-spin text-slate-400" />}
          <span className="absolute inset-0 hidden items-center justify-center bg-black/40 text-white group-hover:flex"><Eye size={18} /></span>
        </button>
      ) : (
        <label className={cx("flex h-28 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed text-xs transition", busy ? "border-slate-200 text-slate-400" : "border-slate-300 text-slate-500 hover:border-primary hover:text-primary")}>
          {busy ? <><Loader2 size={20} className="animate-spin" /> Compressing…</> : <><ImagePlus size={20} /> Upload image</>}
          <input type="file" accept="image/*" className="hidden" disabled={busy} onChange={(e) => { onPick(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
      )}
      <select className={cx("input mt-2 !py-1.5 text-xs", error && "invalid")} value={slot.type} onChange={(e) => onType(e.target.value)} aria-label={`Proof ${n} type`}>
        <option value="">Proof type…</option>
        {PROOF_TYPES.map((t) => <option key={t}>{t}</option>)}
      </select>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      {has && (
        <div className="mt-1.5 flex justify-between text-xs">
          <label className="flex cursor-pointer items-center gap-1 font-medium text-primary hover:underline">
            <RefreshCw size={12} /> Replace
            <input type="file" accept="image/*" className="hidden" onChange={(e) => { onPick(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
          <button type="button" onClick={onRemove} className="flex items-center gap-1 text-red-600 hover:underline"><Trash2 size={12} /> Remove</button>
        </div>
      )}
    </div>
  );
}

/** Full-size view of a proof image, fitted to the screen. */
export function ProofViewer({ title, fileId, blob, onClose }: { title: string; fileId?: string; blob?: Blob; onClose: () => void }) {
  const url = useFileUrl(fileId, blob);
  return (
    <Modal open onClose={onClose} title={title} size="xl"
      footer={<>{url && <a href={url} download={`${title.replace(/[^\w-]+/g, "_")}.jpg`} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"><Download size={16} /> Download</a>}<Button onClick={onClose}>Close</Button></>}>
      <div className="flex min-h-[200px] items-center justify-center rounded-lg bg-slate-100 p-2">
        {url ? <img src={url} alt={title} className="max-h-[70vh] max-w-full rounded object-contain" /> : <Loader2 size={22} className="animate-spin text-slate-400" />}
      </div>
    </Modal>
  );
}

/** Read-only list of a customer's proofs (profile page). */
export function ProofList({ proofs }: { proofs?: CustomerProof[] }) {
  const [view, setView] = useState<CustomerProof | null>(null);
  if (!proofs?.length) return <p className="text-sm text-slate-500">No proofs uploaded.</p>;
  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        {proofs.map((p, i) => <ProofThumb key={p.fileId} p={p} n={i + 1} onClick={() => setView(p)} />)}
      </div>
      {view && <ProofViewer title={`Proof ${proofs.indexOf(view) + 1} · ${view.type}`} fileId={view.fileId} onClose={() => setView(null)} />}
    </>
  );
}
function ProofThumb({ p, n, onClick }: { p: CustomerProof; n: number; onClick: () => void }) {
  const url = useFileUrl(p.fileId);
  return (
    <button type="button" onClick={onClick} className="group text-left" title={`View proof ${n}`}>
      <div className="flex h-20 items-center justify-center overflow-hidden rounded-lg bg-slate-100 ring-1 ring-slate-200 group-hover:ring-primary">
        {url ? <img src={url} alt={p.type} className="h-full w-full object-cover" /> : <FileImage size={18} className="text-slate-400" />}
      </div>
      <div className="mt-1 truncate text-xs font-medium text-slate-700">{p.type}</div>
      <div className="text-[11px] text-slate-400">{fmtDate(p.uploadedAt)}</div>
    </button>
  );
}
