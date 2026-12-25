"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Camera, CheckCircle2, MapPin, Phone, Trash2, UserCheck } from "lucide-react";
import { useCan, useDB, useStore } from "@/lib/store";
import { AreaForm } from "@/features/areas/AreaForm";
import { agentAreas, byId, customerDeactivateError, customerViews } from "@/lib/selectors";
import { cx, formatAddress, isValidAadhaar, isValidPan, phone } from "@/lib/utils";
import { useLeaveGuard } from "@/components/LeaveGuard";
import { Alert, Avatar, Button, Card, Field, Modal, PageHeader, Segmented, mobileRule, req, toast, useConfirm, useForm } from "@/components/ui";
import type { Customer } from "@/lib/types";
import { SearchSelect, type SearchOption } from "@/components/ui/SearchSelect";
import { deleteFiles, newFileId, putFile } from "@/lib/files";
import { compressPhoto, TOO_BIG, TOO_BIG_MSG } from "@/lib/image";
import { ProofUploads, slotsFrom, type ProofSlot } from "./Proofs";

type F = {
  name: string; mobile: string; altMobile: string; email: string; aadhaar: string; pan: string; photo: string;
  doorNo: string; street: string; landmark: string; town: string; taluk: string; district: string; pincode: string; areaId: string;
  status: Customer["status"];
};

const SectionTitle = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <div className={cx("mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500", className)}>{children}</div>
);

/** Register / edit a customer. With `onCreated` it runs inside a popup (New EMI wizard): no page header, single column, and the new id is handed back. */
export function CustomerForm({ id, onCreated, onCancel }: { id?: string; onCreated?: (id: string) => void; onCancel?: () => void }) {
  const embedded = !!onCreated;
  const db = useDB();
  const can = useCan();
  const router = useRouter();
  const confirm = useConfirm();
  const saveCustomer = useStore((s) => s.saveCustomer);
  const existing = id ? byId(db.customers, id) : undefined;
  const { values: v, set, errors, validate, setErrors, dirty } = useForm<F>({
    name: existing?.name || "", mobile: existing?.mobile || "", altMobile: existing?.altMobile || "", email: existing?.email || "", photo: existing?.photo || "",
    aadhaar: existing?.aadhaar || "", pan: existing?.pan || "",
    doorNo: existing?.doorNo || "", street: existing?.street || "", landmark: existing?.landmark || "", town: existing?.town || "",
    taluk: existing?.taluk || "", district: existing?.district || "", pincode: existing?.pincode || "", areaId: existing?.areaId || "",
    status: existing?.status || "Active", // new customers start active
  });
  // Aadhaar is unique: flag a repeated number as soon as all 12 digits are in
  const aadhaarOwner = v.aadhaar.length === 12 ? db.customers.find((x) => x.aadhaar === v.aadhaar && x.id !== id) : undefined;
  // an existing customer with running EMIs cannot be switched to inactive
  const statusBlock = id && existing?.status !== "Inactive" ? customerDeactivateError(db, id) : null;
  const inp = (k: keyof F) => cx("input", errors[k] && "invalid");
  const fullAddress = v.doorNo || v.street || v.town || v.taluk || v.district ? formatAddress(v) : "";
  // choosing an area pre-fills an empty taluk / district from other customers of that area (still editable)
  const pickArea = (areaId: string) => {
    set("areaId", areaId);
    const ref = db.customers.find((c) => c.areaId === areaId && c.taluk && c.district);
    if (ref && !v.taluk.trim()) set("taluk", ref.taluk);
    if (ref && !v.district.trim()) set("district", ref.district);
  };
  const [saved, setSaved] = useState<string | null>(null);
  const [slots, setSlots] = useState<ProofSlot[]>(() => slotsFrom(existing?.proofs));
  const [slots0] = useState(slots);
  const [newArea, setNewArea] = useState<string | null>(null); // search text when "Add new area" was picked
  useLeaveGuard(!saved && (dirty || slots !== slots0), id ? "Your changes to this customer have not been saved." : "The customer details you entered have not been saved and will be lost.");
  const [proofErr, setProofErr] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState(false);
  const area = byId(db.areas, v.areaId);
  const agent = byId(db.agents, area?.agentId);
  // active areas (plus the customer's current one), A–Z; code and localities are searchable too
  const areaOptions: SearchOption[] = db.areas.filter((a) => a.status === "Active" || a.id === existing?.areaId)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((a) => ({ value: a.id, label: a.name, hint: byId(db.agents, a.agentId)?.name, keywords: `${a.code} ${a.description}` }));

  if (id && !existing) return <Alert tone="danger" title="Customer not found" />;

  // any size is accepted – the photo is shrunk to a small profile picture (about 480 px, under ~60 KB)
  const onPhoto = async (file?: File) => {
    if (!file) return;
    if (file.size > TOO_BIG) return toast.error(TOO_BIG_MSG);
    try { set("photo", await compressPhoto(file)); }
    catch (e) { toast.error(e instanceof Error ? e.message : "This photo could not be used."); }
  };

  const submit = async () => {
    const ok = validate({
      name: (x) => req("Customer name")(x) || (String(x).trim().length < 3 && "Enter the full name"),
      mobile: mobileRule(true),
      altMobile: (x, all) => mobileRule(false)(x) || (x && x === all.mobile && "Alternate number must differ from the primary number"),
      email: (x) => !!x && !/^\S+@\S+\.\S+$/.test(String(x)) && "Enter a valid email address",
      aadhaar: (x) => !x ? "Aadhaar number is required" : (String(x).length !== 12 ? "Aadhaar number must be 12 digits" : !isValidAadhaar(String(x)) ? "This is not a valid Aadhaar number – please check it" : !!aadhaarOwner && "Customer already exists with this Aadhaar number"),
      pan: (x) => !!x && !isValidPan(String(x)) && "PAN must be 5 letters, 4 digits and 1 letter (e.g. ABCDE1234F)",
      doorNo: req("Door no."),
      street: req("Street"),
      town: req("Village / town"),
      taluk: req("Taluk"),
      district: req("District"),
      pincode: (x) => !!x && !/^[1-9]\d{5}$/.test(String(x)) && "Enter a valid 6-digit PIN code",
      areaId: (x) => !x && "Area selection is mandatory – every customer must belong to an area",
      status: (x) => x === "Inactive" && statusBlock ? statusBlock : false,
    });
    const pe: Record<number, string> = {};
    slots.forEach((s, i) => { if ((s.fileId || s.blob) && !s.type) pe[i] = "Select the proof type"; });
    setProofErr(pe);
    if (!ok || Object.keys(pe).length) { toast.error("Please correct the highlighted fields."); return; }
    const dup = customerViews(db).find((c) => c.mobile === v.mobile && c.id !== id);
    if (dup) { setErrors({ mobile: `Already registered to ${dup.name} (${dup.id})` }); return; }
    if (existing && existing.areaId !== v.areaId) {
      const ok2 = await confirm({
        title: "Change customer area?",
        message: <>The customer will move from <b>{byId(db.areas, existing.areaId)?.name}</b> to <b>{area?.name}</b>. Future collections will be handled by <b>{agent?.name}</b>. Past payments keep their original collector and area.</>,
        confirmText: "Change area",
      });
      if (!ok2) return;
    }
    const t = (s: string) => s.trim();
    // store newly picked proof images first, then save the customer with references to them
    setSaving(true);
    const added: string[] = [];
    let proofs;
    try {
      proofs = await Promise.all(slots.filter((s) => s.fileId || s.blob).map(async (s) => {
        let fileId = s.fileId;
        if (s.blob) { fileId = await putFile(newFileId(), s.blob); added.push(fileId); }
        return { fileId: fileId!, type: s.type, size: s.size || s.blob?.size || 0, uploadedAt: s.uploadedAt || new Date().toISOString() };
      }));
    } catch {
      setSaving(false); void deleteFiles(added);
      toast.error("The proof images could not be saved. Please try again."); return;
    }
    const r = saveCustomer({
      ...v, name: t(v.name), photo: v.photo || undefined, doorNo: t(v.doorNo), street: t(v.street), landmark: t(v.landmark),
      town: t(v.town), taluk: t(v.taluk), district: t(v.district), pincode: t(v.pincode), proofs,
    }, id);
    setSaving(false);
    if (!r.ok) void deleteFiles(added);
    else { const keep = new Set(proofs.map((p) => p.fileId)); void deleteFiles((existing?.proofs || []).map((p) => p.fileId).filter((f) => !keep.has(f))); }
    if (!r.ok) {
      if (/Aadhaar/.test(r.error)) setErrors({ aadhaar: r.error }); else if (/PAN/.test(r.error)) setErrors({ pan: r.error });
      else if (/inactive/.test(r.error)) setErrors({ status: r.error });
      toast.error(r.error); return;
    }
    toast.success(id ? "Customer details updated." : <>Customer <b>{v.name}</b> registered ({r.id}).</>);
    if (onCreated && !id) { onCreated(r.id); return; }
    if (id) router.push(`/customers/view?id=${encodeURIComponent(id)}`);
    else if (v.status === "Active" && new URLSearchParams(window.location.search).get("return") === "emi") router.push(`/accounts/new?customer=${r.id}`);
    else setSaved(r.id);
  };

  if (saved) {
    return (
      <div className="mx-auto max-w-lg surface rounded-3xl p-8 text-center">
        <CheckCircle2 size={48} className="mx-auto text-emerald-500" />
        <h1 className="mt-3 text-xl font-semibold">Customer registered</h1>
        <p className="mt-1 text-sm text-slate-500"><b>{v.name}</b> · {saved} · {area?.name}</p>
        <p className="mt-1 text-sm text-slate-500">Assigned collection agent: <b>{agent?.name || "—"}</b></p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          {v.status === "Active" && <Button href={`/accounts/new?customer=${saved}`}>Create EMI account</Button>}
          <Button variant="secondary" href={`/customers/view?id=${encodeURIComponent(saved)}`}>View profile</Button>
          <Button variant="ghost" onClick={() => location.reload()}>Register another</Button>
        </div>
      </div>
    );
  }

  return (
    <>
      {!embedded && <PageHeader title={id ? `Edit customer · ${existing?.name}` : "Register new customer"} subtitle="Fields marked * are required. Area assignment is mandatory."
        crumbs={[{ label: "Home", href: "/dashboard" }, { label: "Customers", href: "/customers" }, ...(id ? [{ label: existing!.name, href: `/customers/view?id=${encodeURIComponent(id)}` }] : []), { label: id ? "Edit" : "Register" }]} />}
      <div className={cx("grid gap-5", !embedded && "xl:grid-cols-3")}>
        <div className={cx("space-y-5", !embedded && "xl:col-span-2")}>
          <Card title="Customer details" subtitle="The area decides which collection agent is responsible for this customer.">
            <div className="flex flex-col gap-4 sm:flex-row">
              {/* photo (optional) */}
              <div className="flex shrink-0 flex-row items-center gap-3 sm:w-20 sm:flex-col sm:gap-1.5">
                {v.photo ? <img src={v.photo} alt="Customer" className="h-16 w-16 rounded-full object-cover ring-2 ring-slate-100" /> : <div className="flex h-16 w-16 items-center justify-center rounded-full bg-slate-100 text-slate-400">{v.name ? <Avatar name={v.name} size={64} /> : <Camera size={22} />}</div>}
                <div className="flex flex-col items-start gap-1 sm:items-center">
                  <label className="cursor-pointer text-xs font-medium text-primary hover:underline">
                    {v.photo ? "Change" : "Add photo"}
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => { void onPhoto(e.target.files?.[0]); e.target.value = ""; }} />
                  </label>
                  {v.photo && <button type="button" className="flex items-center gap-1 text-xs text-red-600" onClick={() => set("photo", "")}><Trash2 size={12} /> Remove</button>}
                </div>
              </div>

              <div className="flex-1">
              <SectionTitle>Personal details</SectionTitle>
              <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
                <Field label="Customer name" required error={errors.name}>
                  <input className={cx("input", errors.name && "invalid")} value={v.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Ramesh Kumar" />
                </Field>
                <Field label="Mobile number" required error={errors.mobile}>
                  <div className="flex"><span className="inline-flex items-center rounded-l-lg border border-r-0 border-slate-300 bg-slate-50 px-2 text-sm text-slate-500">+91</span>
                    <input className={cx("input rounded-l-none", errors.mobile && "invalid")} inputMode="numeric" maxLength={10} value={v.mobile} onChange={(e) => set("mobile", e.target.value.replace(/\D/g, ""))} placeholder="10-digit number" /></div>
                </Field>
                <Field label="Alternate mobile" error={errors.altMobile}>
                  <input className={cx("input", errors.altMobile && "invalid")} inputMode="numeric" maxLength={10} value={v.altMobile} onChange={(e) => set("altMobile", e.target.value.replace(/\D/g, ""))} placeholder="Optional" />
                </Field>

                <Field label="Email address" error={errors.email}>
                  <input type="email" className={cx("input", errors.email && "invalid")} value={v.email} onChange={(e) => set("email", e.target.value)} placeholder="Optional – name@example.com" />
                </Field>
                <Field label="Aadhaar number" required error={aadhaarOwner ? undefined : errors.aadhaar}>
                  <input className={cx(inp("aadhaar"), aadhaarOwner && "invalid")} inputMode="numeric" autoComplete="off" maxLength={14} value={v.aadhaar.replace(/(\d{4})(?=\d)/g, "$1 ")}
                    onChange={(e) => set("aadhaar", e.target.value.replace(/\D/g, "").slice(0, 12))} placeholder="12-digit Aadhaar number" />
                  {aadhaarOwner && (
                    <span className="mt-1.5 block rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                      <b>Customer already exists.</b> This Aadhaar number is registered to <b>{aadhaarOwner.name}</b> ({aadhaarOwner.id} · {phone(aadhaarOwner.mobile)}).{" "}
                      <Link href={`/customers/view?id=${encodeURIComponent(aadhaarOwner.id)}`} className="font-semibold underline">View profile</Link>
                    </span>
                  )}
                </Field>
                <Field label="PAN number" error={errors.pan}>
                  <input className={inp("pan")} autoComplete="off" maxLength={10} value={v.pan}
                    onChange={(e) => set("pan", e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} placeholder="Optional – e.g. ABCDE1234F" />
                </Field>
                <Field label="Area" required error={errors.areaId}>
                  <SearchSelect options={areaOptions} value={v.areaId} onChange={pickArea} invalid={!!errors.areaId}
                    placeholder="Select area" searchPlaceholder="Search area, code, locality or agent…" ariaLabel="Area"
                    onCreate={can("areas", "create") ? (q) => setNewArea(q) : undefined} createLabel="Add new area" />
                </Field>
                <Field label="Customer status" required error={errors.status}
                  hint={!errors.status && (v.status === "Active" ? "Active customers can be given new EMI accounts." : "Inactive customers cannot be given new EMI accounts.")}>
                  <div><Segmented options={[{ key: "Active", label: "Active" }, { key: "Inactive", label: "Inactive" }]} value={v.status}
                    onChange={(k) => { set("status", k); setErrors((e) => ({ ...e, status: k === "Inactive" && statusBlock ? statusBlock : undefined })); }} /></div>
                </Field>
              </div>

              <SectionTitle className="mt-5 border-t border-slate-100 pt-4">Address</SectionTitle>
              <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
                <Field label="Door no." required error={errors.doorNo}>
                  <input className={inp("doorNo")} value={v.doorNo} onChange={(e) => set("doorNo", e.target.value)} placeholder="e.g. 14 or 7/3" />
                </Field>
                <Field label="Street" required error={errors.street}>
                  <input className={inp("street")} value={v.street} onChange={(e) => set("street", e.target.value)} placeholder="e.g. Adivaram Main Road" />
                </Field>
                <Field label="Landmark">
                  <input className="input" value={v.landmark} onChange={(e) => set("landmark", e.target.value)} placeholder="Optional – e.g. Near bus stop" />
                </Field>
                <Field label="Village / town" required error={errors.town}>
                  <input className={inp("town")} value={v.town} onChange={(e) => set("town", e.target.value)} placeholder="e.g. Palani" />
                </Field>
                <Field label="Taluk" required error={errors.taluk}>
                  <input className={inp("taluk")} value={v.taluk} onChange={(e) => set("taluk", e.target.value)} placeholder="e.g. Palani" />
                </Field>
                <Field label="District" required error={errors.district}>
                  <input className={inp("district")} value={v.district} onChange={(e) => set("district", e.target.value)} placeholder="e.g. Dindigul" />
                </Field>
                <Field label="PIN code" error={errors.pincode}>
                  <input className={inp("pincode")} inputMode="numeric" maxLength={6} value={v.pincode} onChange={(e) => set("pincode", e.target.value.replace(/\D/g, ""))} placeholder="Optional – 6 digits" />
                </Field>
              </div>
              {fullAddress && (
                <div className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                  <span className="font-medium text-slate-500">Full address: </span>{fullAddress}{v.landmark.trim() && <> · Landmark: {v.landmark.trim()}</>}
                </div>
              )}

              <SectionTitle className="mt-5 border-t border-slate-100 pt-4">Proofs</SectionTitle>
              <ProofUploads slots={slots} onChange={(s) => { setSlots(s); setProofErr({}); }} errors={proofErr} />
              </div>
            </div>
          </Card>
        </div>

        <div className="space-y-5">
          <Card title="Assigned collection agent" subtitle="Shown automatically from the selected area">
            {!area && (
              <div className="flex flex-col items-center py-6 text-center text-sm text-slate-500">
                <MapPin size={28} className="mb-2 text-slate-300" />
                Select an area to see the assigned collection agent.
              </div>
            )}
            {area && agent && (
              <div>
                <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
                  <Avatar name={agent.name} size={44} />
                  <div>
                    <div className="flex items-center gap-1.5 font-semibold text-slate-900">{agent.name} <UserCheck size={16} className="text-emerald-600" /></div>
                    <div className="text-xs text-slate-500">{agent.id} · Collection agent for {area.code}</div>
                    <div className="mt-0.5 flex items-center gap-1 text-xs text-slate-600"><Phone size={12} /> {phone(agent.mobile)}</div>
                  </div>
                </div>
                <div className="mt-3 text-xs text-slate-500">{agent.name.split(" ")[0]} also covers: {agentAreas(db, agent.id).filter((a) => a.id !== area.id).map((a) => a.name).join(", ") || "no other areas"}.</div>
              </div>
            )}
          </Card>
          <Card>
            <div className="flex flex-col gap-2">
              <Button size="lg" onClick={submit} disabled={saving}>{saving ? "Saving…" : id ? "Save changes" : "Register customer"}</Button>
              <Button variant="secondary" onClick={() => (onCancel ? onCancel() : router.back())}>Cancel</Button>
            </div>
          </Card>
        </div>
      </div>
      <Modal open={newArea !== null} onClose={() => setNewArea(null)} dirty title="Add new area" size="lg">
        {newArea !== null && <AreaForm initialName={newArea} onCancel={() => setNewArea(null)} onCreated={(aid) => { setNewArea(null); pickArea(aid); }} />}
      </Modal>
    </>
  );
}
