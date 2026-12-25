"use client";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Check, CheckCircle2, ChevronLeft, History, ChevronRight, Package, PackagePlus, Search, UserPlus, Wallet, X } from "lucide-react";
import { useCan, useDB, useMe, useStore } from "@/lib/store";
import { useLeaveGuard } from "@/components/LeaveGuard";
import { byId, customerViews } from "@/lib/selectors";
import { calcEMI, dueDate, frequencyLabel, maxRate, METHOD_LABEL, METHOD_SHORT } from "@/lib/emi";
import type { Frequency, InterestMethod } from "@/lib/types";
import { cx, fmtDate, fmtDT, match, money, phone, today } from "@/lib/utils";
import { Alert, Badge, Button, Card, Field, InfoRow, Modal, PageHeader, toast, useConfirm } from "@/components/ui";
import { NumInput } from "@/components/ui/NumInput";
import { CustomerForm } from "@/features/customers/CustomerForm";
import { ProductForm } from "@/features/products/ProductsPage";
import { PlanForm } from "@/features/plans/PlanForm";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { AgentCell } from "@/components/common";

/* An unfinished wizard is kept as a draft (per user, in this browser) so leaving the page by mistake loses nothing. */
interface Draft { s: WizardState; step: number; custLocked: boolean; prodLocked: boolean; savedAt: string }
const draftKey = (uid: string) => `emi-wizard-draft:${uid}`;
const readDraft = (uid: string): Draft | null => { try { return JSON.parse(localStorage.getItem(draftKey(uid)) || "null"); } catch { return null; } };

const STEPS = ["Select customer", "Select product", "Payment details", "EMI calculation", "Confirmation"];

interface WizardState {
  customerId: string; productId: string; price: number; planId: string; down: number;
  rate: number; method: InterestMethod; frequency: Frequency; n: number; customDays: number; startDate: string;
  /** custom plan: interest entered in rupees */
  interestAmount: number;
  /** first EMI date; empty = one period after the sale (follows the frequency until picked) */
  firstDue: string;
}

export function NewAccountWizard() {
  const db = useDB();
  const sp = useSearchParams();
  const createAccount = useStore((s) => s.createAccount);
  const confirm = useConfirm();
  const can = useCan();
  const pre = sp.get("customer") || "";
  const preCust = byId(db.customers, pre);
  const preOk = preCust?.status === "Active"; // EMI accounts only for active customers
  const [step, setStep] = useState(preOk ? 1 : 0);
  const [done, setDone] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [pq, setPq] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  // double-click locks the choice: the list shrinks to the picked customer / product until "Change"
  const [custLocked, setCustLocked] = useState(preOk);
  const [prodLocked, setProdLocked] = useState(false);
  const [newCust, setNewCust] = useState(false);
  const [newProd, setNewProd] = useState(false);
  const [newPlan, setNewPlan] = useState(false);
  const defPlan = db.plans.find((p) => p.id === db.settings.emi.defaultPlanId && p.status === "Active") || db.plans.find((p) => p.status === "Active")!;
  const [s, setS] = useState<WizardState>({
    customerId: preOk ? pre : "", productId: "", price: 0, planId: defPlan.id, down: 0,
    rate: defPlan.rate, method: defPlan.method, frequency: defPlan.frequency, n: defPlan.n, customDays: defPlan.customDays, startDate: today(),
    interestAmount: 0, firstDue: "",
  });
  const upd = (p: Partial<WizardState>) => { setS((x) => ({ ...x, ...p })); setErrors({}); };

  // ---- draft: offered on return, saved while the wizard has entries, cleared once the account is created ----
  const uid = useMe()?.id || "";
  const [draft, setDraft] = useState<Draft | null>(() => {
    const d = uid ? readDraft(uid) : null;
    return d && byId(db.customers, d.s.customerId) ? d : null; // ignore drafts whose customer no longer exists
  });
  const dirty = !done && (!!s.productId || (!!s.customerId && s.customerId !== (preOk ? pre : "")));
  useLeaveGuard(dirty, "Your progress is kept as a draft – open New EMI account again to resume where you stopped.");
  useEffect(() => {
    if (!uid || draft) return; // don't overwrite a draft the user has not resumed or discarded yet
    if (dirty) localStorage.setItem(draftKey(uid), JSON.stringify({ s, step, custLocked, prodLocked, savedAt: new Date().toISOString() } satisfies Draft));
  }, [uid, draft, dirty, s, step, custLocked, prodLocked]);
  const discardDraft = () => { localStorage.removeItem(draftKey(uid)); setDraft(null); };
  const resumeDraft = () => {
    if (!draft) return;
    const d = draft.s;
    const prod = byId(db.products, d.productId);
    // the sale is today; an old first EMI date is dropped (it then follows the frequency again)
    setS({ ...d, productId: prod && prod.status === "Active" && prod.stock > 0 ? d.productId : "", startDate: today(), firstDue: d.firstDue && d.firstDue >= today() ? d.firstDue : "" });
    setStep(prod ? draft.step : Math.min(draft.step, 1)); setCustLocked(draft.custLocked); setProdLocked(!!prod && draft.prodLocked); setErrors({});
    setDraft(null);
    toast.success("Draft restored – continue where you stopped.");
  };

  const customers = useMemo(() => customerViews(db).filter((c) => c.status === "Active"), [db]);
  const cust = customers.find((c) => c.id === s.customerId);
  const product = byId(db.products, s.productId);
  const plan = byId(db.plans, s.planId);
  const minDown = plan ? Math.ceil((s.price * plan.minDownPct) / 100) : 0;
  // until a date is picked, the first EMI is one period after the sale
  const firstDue = s.firstDue || dueDate(s.startDate, s.frequency, 1, s.customDays);
  const emi = useMemo(
    () => (s.price > 0 && s.down < s.price && s.n > 0 ? calcEMI({ price: s.price, down: s.down, rate: s.rate, method: s.method, frequency: s.frequency, n: s.n, customDays: s.customDays, startDate: s.startDate, roundTo: db.settings.emi.roundTo, interestAmount: s.interestAmount, firstDue: firstDue }) : null),
    [s, firstDue, db.settings.emi.roundTo]
  );

  // entered interest that does not split into equal rounded instalments → suggest the nearest amounts that do
  const evenOptions = (() => {
    if (s.method !== "FIXED_AMOUNT" || !emi || emi.n < 2 || emi.schedule[emi.n - 1].amount === emi.inst) return [];
    const R = Math.max(1, db.settings.emi.roundTo || 1), P = emi.principal;
    const lo = Math.floor((P + emi.interest) / emi.n / R) * R;
    return [lo, lo + R].map((inst) => ({ inst, interest: inst * emi.n - P })).filter((o) => o.interest >= 0 && o.interest <= P);
  })();
  const choosePlan = (id: string) => {
    const p = byId(useStore.getState().db.plans, id)!; // fresh state: the plan may have just been created in the popup
    upd({ planId: id, rate: p.isCustom ? 0 : p.rate, method: p.isCustom ? "FIXED_AMOUNT" : p.method, interestAmount: 0, frequency: p.frequency, n: p.n, customDays: p.customDays, down: Math.max(s.down, Math.ceil((s.price * p.minDownPct) / 100 / 100) * 100) });
  };
  const chooseProduct = (id: string) => {
    const p = byId(useStore.getState().db.products, id)!; // fresh state: the product may have just been added in the popup
    const down = plan ? Math.ceil((p.sellingPrice * Math.max(plan.minDownPct, 10)) / 100 / 100) * 100 : 0;
    upd({ productId: id, price: p.sellingPrice, down });
  };

  const validate = (st: number) => {
    const e: Record<string, string> = {};
    if (st === 0 && !cust) e.customer = "Select a customer to continue";
    if (st === 1) {
      if (!product) e.product = "Select the purchased product";
      if (!(s.price > 0)) e.price = "Enter a valid selling price";
    }
    if (st === 2) {
      if (!plan) e.plan = "Select an EMI plan";
      if (s.down < minDown) e.down = `Minimum down payment for ${plan?.name} is ${plan?.minDownPct}% (${money(minDown)})`;
      if (s.down >= s.price) e.down = "Down payment must be less than the selling price";
      if (!(s.n >= 1 && s.n <= 120)) e.n = "Instalments must be between 1 and 120";
      if (s.method === "FIXED_AMOUNT") {
        if (!(s.interestAmount >= 0) || !Number.isFinite(s.interestAmount)) e.interestAmount = "Enter the interest amount (0 for no interest)";
        else if (s.interestAmount > s.price - s.down) e.interestAmount = `Interest cannot be more than the financed amount (${money(s.price - s.down)})`;
      } else if (s.rate < 0 || s.rate > maxRate(s.method)) e.rate = `Interest must be between 0% and ${maxRate(s.method)}%`;
      if (s.frequency === "Custom" && !(s.customDays >= 1 && s.customDays <= 90)) e.customDays = "Interval must be 1–90 days";
      if (!firstDue) e.firstDue = "First EMI date is required";
      else if (firstDue < s.startDate) e.firstDue = `First EMI date cannot be before the sale date (${fmtDate(s.startDate)})`;
    }
    setErrors(e);
    return !Object.keys(e).length;
  };
  const next = () => { if (validate(step)) setStep(step + 1); };

  const submit = async () => {
    if (!cust || !product || !plan || !emi) return;
    const ok = await confirm({
      title: "Create EMI account?",
      message: <>Create an EMI account for <b>{cust.name}</b> – {product.name}: {emi.n} × {money(emi.inst)} ({frequencyLabel(s.frequency, s.customDays)}), total payable <b>{money(emi.total)}</b>. One unit will be deducted from stock.</>,
      confirmText: "Create account",
    });
    if (!ok) return;
    const r = createAccount({ ...s, price: s.price, down: s.down, firstDue });
    if (!r.ok) { toast.error(r.error); return; }
    toast.success(<>EMI account <b>{r.id}</b> created successfully.</>);
    setDone(r.id);
    localStorage.removeItem(draftKey(uid));
  };

  const reset = () => { setDone(null); setStep(0); setQ(""); setCustLocked(false); setProdLocked(false); setS({ ...s, customerId: "", productId: "", price: 0, down: 0 }); };

  const crumbs = [{ label: "Home", href: "/dashboard" }, { label: "EMI Accounts", href: "/accounts" }, { label: "New EMI account" }];

  if (done) {
    return (
      <>
        <PageHeader title="EMI account created" crumbs={crumbs} />
        <Card className="mx-auto max-w-xl text-center">
          <CheckCircle2 size={56} className="mx-auto text-emerald-500" />
          <h2 className="mt-3 text-lg font-semibold">Account {done} is active</h2>
          <p className="mt-1 text-sm text-slate-500">Linked to {cust?.name}, {product?.name}, {plan?.name}, {cust?.area.name} and agent {cust?.agent?.name}.</p>
          <div className="mx-auto mt-4 max-w-sm rounded-lg bg-slate-50 p-4 text-left">
            <InfoRow label="Instalment">{emi && `${emi.n} × ${money(emi.inst)}`}</InfoRow>
            <InfoRow label="First due">{emi && fmtDate(emi.firstDue)}</InfoRow>
            <InfoRow label="Total payable">{emi && money(emi.total)}</InfoRow>
          </div>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Button href={`/accounts/view?id=${encodeURIComponent(done)}`}>View EMI account</Button>
            <Button variant="secondary" icon={<Wallet size={16} />} href={`/collection?account=${done}&back=${encodeURIComponent(`/accounts/view?id=${encodeURIComponent(done)}`)}`}>Collect first instalment</Button>
            <Button variant="secondary" onClick={reset}>Create another</Button>
            <Button variant="ghost" icon={<ArrowLeft size={16} />} href="/accounts">Back to EMI accounts</Button>
          </div>
        </Card>
      </>
    );
  }

  const custList = custLocked && cust ? [cust] : customers.filter((c) => match(q, c.name, c.mobile, c.id, c.area.name)).slice(0, 8);
  const prodList = prodLocked && product ? [product] : db.products.filter((p) => p.status === "Active" && match(pq, p.name, p.code, p.category, p.brand));
  // instalment counts across the customer's ongoing EMIs
  const live = cust ? cust.accounts.filter((a) => a.accStatus === "Active" || a.accStatus === "Overdue") : [];
  const past = cust ? cust.accounts.length - live.length : 0;
  const counts = live.reduce((t, a) => ({ paid: t.paid + a.instDone, pending: t.pending + a.overdueRows.length, toPay: t.toPay + Math.max(0, a.n - a.instDone - a.overdueRows.length), total: t.total + a.n }), { paid: 0, pending: 0, toPay: 0, total: 0 });
  const onCustomerCreated = (id: string) => {
    setNewCust(false);
    const c = byId(useStore.getState().db.customers, id);
    if (c?.status !== "Active") { toast.warning(`${c?.name} was registered as inactive, so no EMI account can be created for them.`); return; }
    setQ(""); upd({ customerId: id }); setCustLocked(true);
  };

  return (
    <>
      <PageHeader title="New EMI account" subtitle="Register a product purchase on an instalment plan" crumbs={crumbs} />
      {draft && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
          <span className="flex items-center gap-2"><History size={18} className="shrink-0" />
            <span>You have an unfinished EMI account from {fmtDT(draft.savedAt)}: <b>{byId(db.customers, draft.s.customerId)?.name}</b>{byId(db.products, draft.s.productId) && <> · {byId(db.products, draft.s.productId)!.name}</>} (step {draft.step + 1} of {STEPS.length}).</span>
          </span>
          <span className="flex gap-2"><Button size="sm" onClick={resumeDraft}>Resume</Button><Button size="sm" variant="ghost" onClick={discardDraft}>Discard</Button></span>
        </div>
      )}

      {/* Stepper */}
      <ol className="mb-5 flex gap-1 overflow-x-auto surface rounded-2xl p-2 thin-scroll">
        {STEPS.map((t, i) => (
          <li key={t} className="flex-1">
            <button type="button" disabled={i > step} onClick={() => i < step && setStep(i)}
              className={cx("flex w-full items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-left text-sm",
                i === step ? "bg-blue-50 text-primary" : i < step ? "text-slate-700 hover:bg-slate-50" : "text-slate-400")}>
              <span className={cx("flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                i < step ? "bg-emerald-500 text-white" : i === step ? "bg-primary text-white" : "bg-slate-200 text-slate-500")}>
                {i < step ? <Check size={14} /> : i + 1}
              </span>
              <span className="font-medium">{t}</span>
            </button>
          </li>
        ))}
      </ol>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {step === 0 && (
            <Card title="Step 1 – Select customer" subtitle="Search by name, mobile, ID or area · double-click to select"
              actions={can("customers", "create") && <Button variant="outline" size="sm" icon={<UserPlus size={14} />} onClick={() => setNewCust(true)}>Register new customer</Button>}>
              {custLocked && cust ? (
                <div className="flex items-center justify-between gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                  <span className="flex items-center gap-1.5"><CheckCircle2 size={16} /> Customer selected – press <b>Continue</b>.</span>
                  <Button size="sm" variant="ghost" icon={<X size={14} />} onClick={() => setCustLocked(false)}>Change</Button>
                </div>
              ) : (
                <div className="relative">
                  <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input className="input pl-9" placeholder="Type to search customers…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
                </div>
              )}
              {preCust && !preOk && <div className="mt-3"><Alert tone="warning" title={`${preCust.name} (${preCust.id}) is inactive`}>EMI accounts cannot be created for inactive customers. Activate the customer from their edit page first, or pick another customer.</Alert></div>}
              {errors.customer && <p className="mt-2 text-sm text-red-600">{errors.customer}</p>}
              <ul className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
                {custList.map((c) => (
                  <li key={c.id}>
                    <button type="button" onClick={() => upd({ customerId: c.id })} onDoubleClick={() => { upd({ customerId: c.id }); setCustLocked(true); }} className={cx("flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50", c.id === s.customerId && "bg-blue-50")}>
                      <div>
                        <div className="font-medium text-slate-800">{c.name} <span className="text-xs text-slate-400">{c.id}</span></div>
                        <div className="text-xs text-slate-500">{phone(c.mobile)} · {c.area.name} · {c.activeCount} ongoing EMI{c.activeCount === 1 ? "" : "s"}{c.overdueAmt > 0 && <span className="text-red-600"> · {money(c.overdueAmt)} overdue</span>}</div>
                      </div>
                      {c.id === s.customerId ? <Badge tone="blue">Selected</Badge> : <ChevronRight size={16} className="text-slate-300" />}
                    </button>
                  </li>
                ))}
                {!custList.length && <li className="px-4 py-6 text-center text-sm text-slate-500">No customers match.{can("customers", "create") && <> <button type="button" className="text-primary underline" onClick={() => setNewCust(true)}>Register a new customer</button></>}</li>}
              </ul>
            </Card>
          )}

          {step === 1 && (
            <Card title="Step 2 – Select product" subtitle="Only active products with stock are available · double-click to select"
              actions={can("products", "create") && <Button variant="outline" size="sm" icon={<PackagePlus size={14} />} onClick={() => setNewProd(true)}>Add new product</Button>}>
              {prodLocked && product ? (
                <div className="mb-3 flex items-center justify-between gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                  <span className="flex items-center gap-1.5"><CheckCircle2 size={16} /> Product selected – check the selling price and press <b>Continue</b>.</span>
                  <Button size="sm" variant="ghost" icon={<X size={14} />} onClick={() => setProdLocked(false)}>Change</Button>
                </div>
              ) : (
                <div className="relative mb-3">
                  <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input className="input pl-9" placeholder="Search product, code, category…" value={pq} onChange={(e) => setPq(e.target.value)} />
                </div>
              )}
              {errors.product && <p className="mb-2 text-sm text-red-600">{errors.product}</p>}
              <div className="grid gap-2 sm:grid-cols-2">
                {!prodList.length && <p className="col-span-full py-6 text-center text-sm text-slate-500">No products match.</p>}
                {prodList.map((p) => (
                  <button key={p.id} type="button" disabled={p.stock <= 0} onClick={() => chooseProduct(p.id)} onDoubleClick={() => { chooseProduct(p.id); setProdLocked(true); }}
                    className={cx("flex items-start gap-3 rounded-lg border p-3 text-left transition disabled:cursor-not-allowed disabled:opacity-50",
                      p.id === s.productId ? "border-primary bg-blue-50 ring-2 ring-blue-100" : "border-slate-200 hover:border-blue-300")}>
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">{p.image ? <img src={p.image} alt="" className="h-10 w-10 rounded-lg object-cover" /> : <Package size={18} />}</span>
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-slate-800">{p.name}</span>
                      <span className="block text-xs text-slate-500">{p.code} · {p.category}</span>
                      <span className="mt-1 flex items-center gap-2 text-sm"><b>{money(p.sellingPrice)}</b><span className={cx("text-xs", p.stock <= 0 ? "text-red-600" : p.stock < 5 ? "text-amber-600" : "text-slate-500")}>{p.stock <= 0 ? "Out of stock" : `${p.stock} in stock`}</span></span>
                    </span>
                  </button>
                ))}
              </div>
              {product && (
                <div className="mt-4 grid gap-4 rounded-lg bg-slate-50 p-4 sm:grid-cols-2">
                  <div><div className="text-xs text-slate-500">Standard selling price</div><div className="text-lg font-semibold">{money(product.sellingPrice)}</div></div>
                  <Field label="Selling price for this sale" required error={errors.price} hint={s.price !== product.sellingPrice ? `Differs from standard by ${money(s.price - product.sellingPrice)}` : "Change if a different price was agreed"}>
                    <input type="number" className={cx("input", errors.price && "invalid")} value={s.price || ""} onChange={(e) => upd({ price: Number(e.target.value) })} />
                  </Field>
                </div>
              )}
            </Card>
          )}

          {step === 2 && plan && (
            <Card title="Step 3 – Payment details">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Selling price"><input className="input" disabled value={money(s.price)} /></Field>
                <Field label="Down payment" required error={errors.down} hint={`Minimum ${plan.minDownPct}% = ${money(minDown)}`}>
                  <input type="number" className={cx("input", errors.down && "invalid")} value={s.down || ""} onChange={(e) => upd({ down: Number(e.target.value) })} />
                </Field>
                <Field label="Financed amount (auto)"><input className="input font-semibold" disabled value={money(Math.max(0, s.price - s.down))} /></Field>
                <Field label="EMI plan" required error={errors.plan} className="sm:col-span-2">
                  <SearchSelect value={s.planId} onChange={choosePlan} ariaLabel="EMI plan" placeholder="Select plan" searchPlaceholder="Search plan, % or instalments…"
                    options={db.plans.filter((p) => p.status === "Active").sort((a, b) => a.rate - b.rate || a.n - b.n || a.name.localeCompare(b.name)).map((p) => ({
                      value: p.id, label: p.name, keywords: `${p.rate}% ${p.n}`,
                      hint: p.isCustom ? "custom terms" : `${p.rate}% ${METHOD_SHORT[p.method]} · ${p.n} ${p.frequency === "Weekly" ? "weeks" : p.frequency === "Monthly" ? "months" : "instalments"}`,
                    }))}
                    onCreate={can("plans", "create") ? () => setNewPlan(true) : undefined} createLabel="Create new plan" />
                </Field>
                <Field label="Payment frequency">
                  <select className="input" disabled={!plan.isCustom} value={s.frequency} onChange={(e) => upd({ frequency: e.target.value as Frequency })}>
                    {["Weekly", "Monthly", "Custom"].map((f) => <option key={f}>{f}</option>)}
                  </select>
                </Field>
                {s.frequency === "Custom" && (
                  <Field label="Interval (days)" required error={errors.customDays}>
                    <NumInput min={1} className={cx("input", errors.customDays && "invalid")} disabled={!plan.isCustom} value={s.customDays} onChange={(x) => upd({ customDays: x })} />
                  </Field>
                )}
                {plan.isCustom ? (
                  <Field label="Interest amount (₹)" required error={errors.interestAmount}
                    hint={emi && s.interestAmount > 0 ? `Total interest for the whole EMI · ${emi.rate}% of the financed amount` : "Total interest agreed with the customer for the whole EMI (0 for none)"}>
                    <input type="number" min={0} step={50} className={cx("input", errors.interestAmount && "invalid")} value={s.interestAmount || ""} placeholder="0"
                      onChange={(e) => upd({ interestAmount: Math.max(0, Number(e.target.value) || 0) })} />
                    {evenOptions.length > 0 && (
                      <span className="mt-1.5 block rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">
                        Last instalment works out to {money(emi!.schedule[emi!.schedule.length - 1].amount)}. For equal instalments use{" "}
                        {evenOptions.map((o, i) => (
                          <span key={o.interest}>{i > 0 && " or "}<button type="button" className="font-semibold underline" onClick={(e) => { e.preventDefault(); upd({ interestAmount: o.interest }); }}>{money(o.interest)}</button> ({s.n} × {money(o.inst)})</span>
                        ))}.
                      </span>
                    )}
                  </Field>
                ) : (
                  <>
                    <Field label="Interest %" hint="Fixed by plan"><input className="input" disabled value={`${s.rate}%`} /></Field>
                    <Field label="Interest method"><input className="input" disabled value={METHOD_LABEL[s.method]} /></Field>
                  </>
                )}
                <Field label="Number of instalments (tenure)" required error={errors.n}>
                  <NumInput min={1} className={cx("input", errors.n && "invalid")} disabled={!plan.isCustom} value={s.n} onChange={(x) => upd({ n: x })} />
                </Field>
                <Field label="First EMI date" required error={errors.firstDue} hint={`Instalment 1 is due on this date, then every ${s.frequency === "Weekly" ? "week" : s.frequency === "Monthly" ? "month" : `${s.customDays} days`}. Sale date: ${fmtDate(s.startDate)}.`}>
                  <input type="date" className={cx("input", errors.firstDue && "invalid")} min={s.startDate} value={firstDue} onChange={(e) => upd({ firstDue: e.target.value })} />
                </Field>
              </div>
              {!plan.isCustom && <p className="mt-3 text-xs text-slate-500">Frequency, tenure and interest come from the selected plan. Choose the <b>Custom Plan</b> to set them per customer.</p>}
            </Card>
          )}

          {step === 3 && emi && (
            <Card title="Step 4 – EMI calculation">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {[
                  ["Product selling price", money(emi.price)], ["Down payment", money(emi.down)], ["Principal financed", money(emi.principal)],
                  ["Interest amount", money(emi.interest)], ["Total payable", money(emi.total)], ["Number of instalments", `${emi.n} (${frequencyLabel(emi.frequency, emi.customDays)})`],
                  ["Instalment amount", money(emi.inst)], ["First due date", fmtDate(emi.firstDue)], ["Final due date", fmtDate(emi.lastDue)],
                ].map(([k, v], i) => (
                  <div key={k} className={cx("rounded-lg p-3", i === 6 ? "bg-blue-50" : i === 4 ? "bg-emerald-50" : "bg-slate-50")}>
                    <div className="text-xs text-slate-500">{k}</div><div className="mt-1 font-semibold">{v}</div>
                  </div>
                ))}
              </div>
              <div className="mt-4 rounded-lg border border-slate-200 p-4">
                <div className="mb-2 text-sm font-semibold">Calculation breakdown</div>
                {emi.lines.map(([k, v]) => <InfoRow key={k} label={k}>{v}</InfoRow>)}
              </div>
              <div className="mt-4">
                <div className="mb-2 text-sm font-semibold">Instalment schedule preview</div>
                <div className="thin-scroll max-h-72 overflow-auto rounded-lg border border-slate-200">
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 bg-slate-50 text-left text-xs uppercase text-slate-500"><tr><th className="px-3 py-2">#</th><th className="px-3 py-2">Due date</th><th className="px-3 py-2 text-right">Principal</th><th className="px-3 py-2 text-right">Interest</th><th className="px-3 py-2 text-right">Amount</th></tr></thead>
                    <tbody>{emi.schedule.map((r) => <tr key={r.no} className="border-t border-slate-100"><td className="px-3 py-1.5">{r.no}</td><td className="px-3 py-1.5">{fmtDate(r.due)}</td><td className="px-3 py-1.5 text-right">{money(r.principal)}</td><td className="px-3 py-1.5 text-right">{money(r.interest)}</td><td className="px-3 py-1.5 text-right font-medium">{money(r.amount)}</td></tr>)}</tbody>
                  </table>
                </div>
              </div>
            </Card>
          )}

          {step === 4 && emi && cust && product && plan && (
            <Card title="Step 5 – Confirmation" subtitle="Review the complete EMI summary before creating the account">
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <div className="mb-1 text-xs font-semibold uppercase text-slate-500">Customer</div>
                  <InfoRow label="Name">{cust.name} ({cust.id})</InfoRow>
                  <InfoRow label="Mobile">{phone(cust.mobile)}</InfoRow>
                  <InfoRow label="Area">{cust.area.name}</InfoRow>
                  <InfoRow label="Collection agent"><AgentCell agent={cust.agent} /></InfoRow>
                </div>
                <div>
                  <div className="mb-1 text-xs font-semibold uppercase text-slate-500">Product & plan</div>
                  <InfoRow label="Product">{product.name}</InfoRow>
                  <InfoRow label="Code">{product.code}</InfoRow>
                  <InfoRow label="EMI plan">{plan.name}</InfoRow>
                  <InfoRow label="Interest">{emi.rate}% · {METHOD_SHORT[emi.method]}</InfoRow>
                </div>
                <div className="sm:col-span-2">
                  <div className="mb-1 text-xs font-semibold uppercase text-slate-500">Payment</div>
                  <div className="grid gap-x-6 sm:grid-cols-2">
                    <InfoRow label="Selling price">{money(emi.price)}</InfoRow>
                    <InfoRow label="Down payment">{money(emi.down)}</InfoRow>
                    <InfoRow label="Principal financed">{money(emi.principal)}</InfoRow>
                    <InfoRow label="Interest">{money(emi.interest)}</InfoRow>
                    <InfoRow label="Total payable">{money(emi.total)}</InfoRow>
                    <InfoRow label="Instalments">{emi.n} × {money(emi.inst)}</InfoRow>
                    <InfoRow label="First due">{fmtDate(emi.firstDue)}</InfoRow>
                    <InfoRow label="Final due">{fmtDate(emi.lastDue)}</InfoRow>
                  </div>
                </div>
              </div>
              <p className="mt-4 text-xs text-slate-500">A unique EMI account number is generated on confirmation. The account is linked to the customer, product, plan, the customer&apos;s area and its collection agent.</p>
            </Card>
          )}

          <div className="mt-4 flex justify-between">
            <Button variant="secondary" icon={<ChevronLeft size={16} />} disabled={step === 0} onClick={() => setStep(step - 1)}>Back</Button>
            {step < 4 ? <Button onClick={next}>Continue <ChevronRight size={16} /></Button> : <Button variant="success" icon={<Check size={16} />} onClick={submit}>Confirm & create account</Button>}
          </div>
        </div>

        {/* Summary side panel – from the payment step on, the EMI schedule comes first and the customer moves to the bottom */}
        <div className="flex flex-col gap-4">
          <Card title="Selected customer" className={step >= 2 ? "order-last" : ""}>
            {cust ? (
              <>
                <div className="font-semibold">{cust.name}</div>
                <div className="text-xs text-slate-500">{cust.id}</div>
                <div className="mt-3">
                  <InfoRow label="Mobile">{phone(cust.mobile)}</InfoRow>
                  <InfoRow label="Area">{cust.area.name}</InfoRow>
                  <InfoRow label="Agent"><AgentCell agent={cust.agent} /></InfoRow>
                </div>
                <div className="mt-3 border-t border-slate-100 pt-3">
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Ongoing EMIs · {live.length}</div>
                  {live.length ? (
                    <>
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="rounded-lg bg-emerald-50 p-2"><div className="text-lg font-semibold text-emerald-700">{counts.paid}</div><div className="text-[11px] text-slate-500">Paid</div></div>
                        <div className={cx("rounded-lg p-2", counts.pending ? "bg-red-50" : "bg-slate-50")}><div className={cx("text-lg font-semibold", counts.pending ? "text-red-600" : "text-slate-700")}>{counts.pending}</div><div className="text-[11px] text-slate-500">Pending (overdue)</div></div>
                        <div className="rounded-lg bg-slate-50 p-2"><div className="text-lg font-semibold text-slate-700">{counts.toPay}</div><div className="text-[11px] text-slate-500">Yet to pay</div></div>
                      </div>
                      <ul className="mt-2 space-y-1.5">
                        {live.map((a) => (
                          <li key={a.id} className="rounded-lg border border-slate-100 px-2.5 py-1.5 text-xs">
                            <div className="flex justify-between gap-2"><span className="truncate font-medium text-slate-700" title={a.product.name}>{a.product.name}</span><Badge>{a.accStatus}</Badge></div>
                            <div className="mt-0.5 text-slate-500">{a.instDone} of {a.n} paid{a.overdueRows.length > 0 && <span className="text-red-600"> · {a.overdueRows.length} overdue</span>} · {money(a.outstanding)} left</div>
                          </li>
                        ))}
                      </ul>
                      <div className="mt-2">
                        <InfoRow label="Outstanding">{money(cust.outstanding)}</InfoRow>
                      </div>
                    </>
                  ) : <p className="text-sm text-slate-500">No ongoing EMIs.</p>}
                  {past > 0 && <p className="mt-2 text-xs text-slate-500">{past} closed EMI{past === 1 ? "" : "s"} in history.</p>}
                </div>
                {cust.overdueAmt > 0 && <div className="mt-3"><Alert tone="warning">Customer has {money(cust.overdueAmt)} overdue on existing accounts.</Alert></div>}
                {!cust.agent && <div className="mt-3"><Alert tone="warning">Customer&apos;s area has no assigned collection agent.</Alert></div>}
              </>
            ) : <p className="text-sm text-slate-500">No customer selected</p>}
          </Card>
          {step === 2 && (
            <Card title="EMI schedule" subtitle={plan ? `${plan.name} · first EMI ${fmtDate(firstDue)}` : undefined}>
              {emi ? (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-lg bg-blue-50 p-2.5"><div className="text-[11px] text-slate-500">Instalment</div><div className="font-semibold text-slate-900">{emi.n} × {money(emi.inst)}</div></div>
                    <div className="rounded-lg bg-emerald-50 p-2.5"><div className="text-[11px] text-slate-500">Total payable</div><div className="font-semibold text-slate-900">{money(emi.total)}</div></div>
                    <div className="rounded-lg bg-slate-50 p-2.5"><div className="text-[11px] text-slate-500">Financed amount</div><div className="font-semibold text-slate-900">{money(emi.principal)}</div></div>
                    <div className="rounded-lg bg-amber-50 p-2.5"><div className="text-[11px] text-slate-500">Interest amount</div><div className="font-semibold text-amber-700">{money(emi.interest)}</div></div>
                    <div className="rounded-lg bg-slate-50 p-2.5"><div className="text-[11px] text-slate-500">First due</div><div className="font-semibold text-slate-900">{fmtDate(emi.firstDue)}</div></div>
                    <div className="rounded-lg bg-slate-50 p-2.5"><div className="text-[11px] text-slate-500">Last due</div><div className="font-semibold text-slate-900">{fmtDate(emi.lastDue)}</div></div>
                  </div>
                  <div className="mt-2 text-xs text-slate-500">{frequencyLabel(emi.frequency, emi.customDays)} · {emi.rate}% {METHOD_SHORT[emi.method]}</div>
                  <div className="thin-scroll mt-3 max-h-80 overflow-y-auto rounded-lg border border-slate-200">
                    <table className="w-full text-sm">
                      <thead className="sticky top-0 bg-slate-50 text-left text-xs uppercase text-slate-500"><tr><th className="px-3 py-1.5">#</th><th className="px-3 py-1.5">Due date</th><th className="px-3 py-1.5 text-right">Interest</th><th className="px-3 py-1.5 text-right">Amount</th></tr></thead>
                      <tbody>{emi.schedule.map((r) => <tr key={r.no} className="border-t border-slate-100"><td className="px-3 py-1 text-slate-500">{r.no}</td><td className="px-3 py-1">{fmtDate(r.due)}</td><td className="px-3 py-1 text-right text-amber-700">{money(r.interest)}</td><td className="px-3 py-1 text-right font-medium">{money(r.amount)}</td></tr>)}</tbody>
                    </table>
                  </div>
                </>
              ) : <p className="text-sm text-slate-500">Enter a down payment below the selling price to see the schedule.</p>}
            </Card>
          )}
          <Card title="Summary">
            <InfoRow label="Product">{product?.name || "—"}</InfoRow>
            <InfoRow label="Price">{s.price ? money(s.price) : "—"}</InfoRow>
            {step >= 2 && <InfoRow label="Plan">{plan?.name || "—"}</InfoRow>}
            {step >= 2 && <InfoRow label="Down payment">{s.down ? money(s.down) : "—"}</InfoRow>}
            {emi && step >= 2 && <><InfoRow label="Instalment">{emi.n} × {money(emi.inst)}</InfoRow><InfoRow label="Total payable">{money(emi.total)}</InfoRow></>}
          </Card>
        </div>
      </div>

      <Modal open={newCust} onClose={() => setNewCust(false)} dirty title="Register new customer" size="xl">
        <CustomerForm onCreated={onCustomerCreated} onCancel={() => setNewCust(false)} />
      </Modal>
      <Modal open={newPlan} onClose={() => setNewPlan(false)} dirty title="Create EMI plan" size="xl">
        {newPlan && <PlanForm onCancel={() => setNewPlan(false)} onCreated={(pid) => {
          setNewPlan(false);
          if (byId(useStore.getState().db.plans, pid)?.status === "Active") choosePlan(pid); else toast.error("The new plan is inactive, so it cannot be used for an EMI yet.");
        }} />}
      </Modal>
      {newProd && <ProductForm onClose={() => setNewProd(false)} onSaved={(id) => {
        const p = byId(useStore.getState().db.products, id);
        if (p && p.status === "Active" && p.stock > 0) { setPq(""); chooseProduct(id); setProdLocked(true); }
        else toast.error("The new product is inactive or has no stock, so it cannot be sold on EMI yet.");
      }} />}
    </>
  );
}
