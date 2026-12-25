"use client";
import { useMemo, useState } from "react";
import { compressProductImage, TOO_BIG, TOO_BIG_MSG } from "@/lib/image";
import { useRouter, useSearchParams } from "next/navigation";
import { Boxes, Eye, ImagePlus, Package, Pencil, Plus, Trash2, AlertTriangle } from "lucide-react";
import { useDelete } from "@/components/useDelete";
import { useViewState } from "@/lib/nav";
import { useCan, useDB, useStore } from "@/lib/store";
import { LOW_STOCK, productCategories, productDeleteError } from "@/lib/selectors";
import type { Product } from "@/lib/types";
import { cx, fmtDate, match, money, num, pct, sum, today } from "@/lib/utils";
import { downloadExcel } from "@/lib/excel";
import { Badge, Button, Card, Field, IconButton, Kpi, Modal, PageHeader, SearchInput, req, toast, useForm } from "@/components/ui";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { DetailGrid, ExportButtons } from "@/components/common";

const NEW_CATEGORY = "__new__";
type StockFilter = "" | "out" | "lowOrOut" | "in";
const STOCK_FILTERS: { v: StockFilter; l: string }[] = [
  { v: "", l: "All stock levels" },
  { v: "lowOrOut", l: `Low or out of stock (≤ ${LOW_STOCK})` },
  { v: "out", l: "Out of stock (0)" },
  { v: "in", l: `In stock (more than ${LOW_STOCK})` },
];
const stockOk = (f: StockFilter, n: number) =>
  !f || (f === "out" ? n === 0 : f === "lowOrOut" ? n <= LOW_STOCK : n > LOW_STOCK);

export function ProductsPage() {
  const db = useDB();
  const can = useCan();
  const router = useRouter();
  const sp = useSearchParams();
  const viewId = sp.get("view");
  const [q, setQ] = useViewState("q", "");
  const [cat, setCat] = useViewState("cat", "");
  const [status, setStatus] = useViewState("status", "");
  const [stock, setStock] = useViewState<StockFilter>("stock", "");
  const categories = productCategories(db);
  const [edit, setEdit] = useState<Product | "new" | null>(null);
  const del = useDelete();
  const deleteProduct = useStore((s) => s.deleteProduct);
  const removeProduct = (p: Product, onDone?: () => void) => del({ noun: "product", name: p.name, block: productDeleteError(db, p.id), run: () => deleteProduct(p.id), onDone });

  const usage = useMemo(() => {
    const m: Record<string, number> = {};
    db.accounts.forEach((a) => (m[a.productId] = (m[a.productId] || 0) + 1));
    return m;
  }, [db.accounts]);

  const rows = db.products.filter((p) => match(q, p.id, p.name, p.code, p.brand, p.model) && (!cat || p.category === cat) && (!status || p.status === status) && stockOk(stock, p.stock));
  const viewing = viewId ? db.products.find((p) => p.id === viewId) : undefined;
  const closeView = () => router.replace("/products");

  const cols: Column<Product>[] = [
    { key: "id", label: "Product ID", render: (p) => <span className="font-medium text-slate-800">{p.id}</span> },
    {
      key: "name", label: "Product name", render: (p) => (
        <div className="flex items-center gap-2.5">
          {p.image ? <img src={p.image} alt="" className="h-9 w-9 rounded-md object-cover" /> : <span className="flex h-9 w-9 items-center justify-center rounded-md bg-slate-100 text-slate-400"><Package size={16} /></span>}
          <div className="max-w-[280px] leading-tight"><div className="truncate font-medium text-slate-800">{p.name}</div><div className="text-xs text-slate-500">{p.brand} · {p.model}</div></div>
        </div>
      ),
    },
    { key: "code", label: "Product code" },
    { key: "category", label: "Category" },
    { key: "purchasePrice", label: "Purchase price", align: "right", render: (p) => money(p.purchasePrice) },
    { key: "sellingPrice", label: "Selling price", align: "right", render: (p) => <span className="font-medium">{money(p.sellingPrice)}</span> },
    { key: "stock", label: "Available stock", align: "right", render: (p) => <span className={p.stock === 0 ? "font-semibold text-red-600" : p.stock <= LOW_STOCK ? "font-semibold text-amber-600" : ""}>{p.stock}</span> },
    { key: "status", label: "Status", stickyRight: true, render: (p) => <Badge>{p.status}</Badge> },
    {
      key: "_a", label: "Actions", stickyRight: true, align: "right", render: (p) => (
        <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <IconButton title="View" onClick={() => router.replace(`/products?view=${p.id}`)}><Eye size={16} /></IconButton>
          {can("products", "edit") && <IconButton title="Edit" tone="primary" onClick={() => setEdit(p)}><Pencil size={16} /></IconButton>}
          {can("products", "delete") && <IconButton title={usage[p.id] ? "Used by EMI accounts – cannot be deleted" : "Delete"} tone="danger" onClick={() => removeProduct(p)}><Trash2 size={16} /></IconButton>}
        </div>
      ),
    },
  ];

  const active = db.products.filter((p) => p.status === "Active");
  const exportXls = () => downloadExcel(`products-${today()}.xlsx`, [
    { label: "Product ID", value: (p: Product) => p.id }, { label: "Name", value: (p) => p.name }, { label: "Code", value: (p) => p.code },
    { label: "Category", value: (p) => p.category }, { label: "Brand", value: (p) => p.brand }, { label: "Model", value: (p) => p.model },
    { label: "Purchase price", value: (p) => p.purchasePrice }, { label: "Selling price", value: (p) => p.sellingPrice }, { label: "Stock", value: (p) => p.stock }, { label: "Status", value: (p) => p.status },
  ], rows, undefined, { title: "Products" });

  return (
    <>
      <PageHeader title="Products" subtitle="Appliance catalogue available for EMI sales" crumbs={[{ label: "Home", href: "/dashboard" }, { label: "Customer Management" }, { label: "Products" }]}
        actions={<>
          <ExportButtons onExcel={exportXls} />
          {can("products", "create") && <Button icon={<Plus size={16} />} onClick={() => setEdit("new")}>Add product</Button>}
        </>} />
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <Kpi label="Total products" value={db.products.length} sub={`${active.length} active`} icon={<Boxes size={20} />} />
        <Kpi label="Units in stock" value={num(sum(db.products, (p) => p.stock))} sub="Across all products" icon={<Package size={20} />} tone="cyan" />
        <Kpi label="Low / out of stock" value={db.products.filter((p) => p.status === "Active" && p.stock <= LOW_STOCK).length} sub={`Active products with ${LOW_STOCK} units or fewer`} icon={<AlertTriangle size={20} />} tone="amber" />
      </div>
      <Card bodyClass="p-0">
        <div className="flex flex-wrap gap-2 border-b border-slate-100 p-4">
          <SearchInput value={q} onChange={setQ} placeholder="Search name, code, brand…" className="w-full sm:w-72" />
          <select className="input !w-auto" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category">
            <option value="">All categories</option>{categories.map((c) => <option key={c}>{c}</option>)}
          </select>
          <select className="input !w-auto" value={stock} onChange={(e) => setStock(e.target.value as StockFilter)} aria-label="Stock level">
            {STOCK_FILTERS.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
          </select>
          <select className="input !w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
            <option value="">All statuses</option><option>Active</option><option>Inactive</option>
          </select>
        </div>
        <DataTable columns={cols} rows={rows} rowKey={(p) => p.id} onRowClick={(p) => router.replace(`/products?view=${p.id}`)} />
      </Card>

      {edit && <ProductForm product={edit === "new" ? undefined : edit} onClose={() => setEdit(null)} />}

      <Modal open={!!viewing} onClose={closeView} title="Product details" size="lg"
        footer={<>
          {viewing && can("products", "delete") && !usage[viewing.id] && <Button variant="ghost" icon={<Trash2 size={16} />} className="mr-auto text-red-600" onClick={() => removeProduct(viewing, closeView)}>Delete</Button>}
          <Button variant="secondary" onClick={closeView}>Close</Button>
          {viewing && can("products", "edit") && <Button icon={<Pencil size={16} />} onClick={() => { setEdit(viewing); closeView(); }}>Edit product</Button>}
        </>}>
        {viewing && (
          <div className="grid gap-5 sm:grid-cols-[180px_1fr]">
            <div className="flex h-44 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
              {viewing.image ? <img src={viewing.image} alt={viewing.name} className="h-full w-full object-cover" /> : <Package size={48} className="text-slate-300" />}
            </div>
            <div>
              <div className="mb-1 flex items-center gap-2"><Badge>{viewing.status}</Badge><span className="text-xs text-slate-500">{viewing.id}</span></div>
              <h3 className="text-lg font-semibold text-slate-900">{viewing.name}</h3>
              <p className="mb-4 text-sm text-slate-500">{viewing.description || "No description"}</p>
              <DetailGrid items={[
                ["Product code", viewing.code], ["Category", viewing.category], ["Brand", viewing.brand], ["Model", viewing.model],
                ["Purchase price", money(viewing.purchasePrice)], ["Selling price", money(viewing.sellingPrice)],
                ["Margin", `${money(viewing.sellingPrice - viewing.purchasePrice)} (${pct(viewing.sellingPrice - viewing.purchasePrice, viewing.sellingPrice)}%)`],
                ["Available stock", `${viewing.stock} units`], ["EMI accounts sold", String(usage[viewing.id] || 0)], ["Added on", fmtDate(viewing.createdAt)],
              ]} />
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}

/** Add / edit product popup. `onSaved` gets the product id (used by the New EMI wizard to select a just-added product). */
export function ProductForm({ product, onClose, onSaved }: { product?: Product; onClose: () => void; onSaved?: (id: string) => void }) {
  const db = useDB();
  const saveProduct = useStore((s) => s.saveProduct);
  const categories = productCategories(db);
  const [newCat, setNewCat] = useState("");
  const f = useForm({
    name: product?.name || "", code: product?.code || "", category: (product?.category || "") as string, brand: product?.brand || "",
    model: product?.model || "", description: product?.description || "", purchasePrice: product ? String(product.purchasePrice) : "",
    sellingPrice: product ? String(product.sellingPrice) : "", stock: product ? String(product.stock) : "", status: product?.status || "Active",
    image: product?.image || "",
  });
  const v = f.values;
  const positive = (label: string) => (x: unknown) => (String(x).trim() === "" ? `${label} is required` : !(Number(x) >= 0) ? `${label} must be a valid number` : undefined);

  const save = () => {
    const addingCat = v.category === NEW_CATEGORY;
    const ok = f.validate({
      name: req("Product name"), code: req("Product code"), brand: req("Brand"),
      category: (x) => !x ? "Category is required" : addingCat && !newCat.trim() ? "Enter the new category name" : addingCat && newCat.trim().length > 40 ? "Keep the name under 40 characters" : undefined,
      purchasePrice: positive("Purchase price"),
      sellingPrice: (x, all) => positive("Selling price")(x) || (Number(x) < Number(all.purchasePrice) ? "Selling price is below purchase price" : undefined),
      stock: (x) => positive("Stock quantity")(x) || (!Number.isInteger(Number(x)) ? "Stock must be a whole number" : undefined),
    });
    if (!ok) return;
    const r = saveProduct({
      name: v.name.trim(), code: v.code.trim().toUpperCase(), category: addingCat ? newCat : v.category, brand: v.brand.trim(), model: v.model.trim(),
      description: v.description.trim(), purchasePrice: Number(v.purchasePrice), sellingPrice: Number(v.sellingPrice), stock: Number(v.stock),
      status: v.status as Product["status"], image: v.image || undefined,
    }, product?.id);
    if (!r.ok) { f.setErrors(/ategory/.test(r.error) ? { category: r.error } : { code: r.error }); toast.error(r.error); return; }
    const added = addingCat && !categories.some((c) => c.toLowerCase() === newCat.trim().toLowerCase());
    toast.success(<>{product ? `Product ${v.name} updated.` : `Product ${v.name} added (${r.id}).`}{added && <> New category <b>{newCat.trim()}</b> added to the list.</>}</>);
    onSaved?.(r.id);
    onClose();
  };
  // any size is accepted – shrunk to about 800 px / 120 KB
  const onImage = async (file?: File) => {
    if (!file) return;
    if (file.size > TOO_BIG) { toast.error(TOO_BIG_MSG); return; }
    try { f.set("image", await compressProductImage(file)); }
    catch (e) { toast.error(e instanceof Error ? e.message : "This image could not be used."); }
  };
  const inp = (k: keyof typeof v) => `input ${f.errors[k] ? "invalid" : ""}`;

  return (
    <Modal open onClose={onClose} dirty={f.dirty} title={product ? `Edit product · ${product.id}` : "Add new product"} size="lg"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save}>{product ? "Save changes" : "Add product"}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Product name" required error={f.errors.name} className="sm:col-span-2"><input className={inp("name")} value={v.name} onChange={(e) => f.set("name", e.target.value)} placeholder="e.g. LG 260L Frost Free Refrigerator" /></Field>
        <Field label="Product code" required error={f.errors.code} hint="Unique SKU, e.g. REF-LG-260"><input className={inp("code")} value={v.code} onChange={(e) => f.set("code", e.target.value)} /></Field>
        <Field label="Category" required error={f.errors.category}>
          <select className={inp("category")} value={v.category} onChange={(e) => f.set("category", e.target.value)}>
            <option value="">Select category</option>{categories.map((c) => <option key={c}>{c}</option>)}
            <option value={NEW_CATEGORY}>Other – add a new category…</option>
          </select>
          {v.category === NEW_CATEGORY && (
            <input className={cx(inp("category"), "mt-2")} value={newCat} autoFocus maxLength={40}
              onChange={(e) => { setNewCat(e.target.value); f.setErrors((x) => ({ ...x, category: undefined })); }} placeholder="New category name, e.g. Mobile Phones" />
          )}
        </Field>
        <Field label="Brand" required error={f.errors.brand}><input className={inp("brand")} value={v.brand} onChange={(e) => f.set("brand", e.target.value)} /></Field>
        <Field label="Model"><input className="input" value={v.model} onChange={(e) => f.set("model", e.target.value)} /></Field>
        <Field label="Description" className="sm:col-span-2"><textarea className="input" rows={2} value={v.description} onChange={(e) => f.set("description", e.target.value)} /></Field>
        <Field label="Purchase price (₹)" required error={f.errors.purchasePrice}><input type="number" min={0} className={inp("purchasePrice")} value={v.purchasePrice} onChange={(e) => f.set("purchasePrice", e.target.value)} /></Field>
        <Field label="Selling price (₹)" required error={f.errors.sellingPrice}
          hint={v.sellingPrice && v.purchasePrice ? `Margin ${money(Number(v.sellingPrice) - Number(v.purchasePrice))}` : undefined}>
          <input type="number" min={0} className={inp("sellingPrice")} value={v.sellingPrice} onChange={(e) => f.set("sellingPrice", e.target.value)} />
        </Field>
        <Field label="Stock quantity" required error={f.errors.stock}><input type="number" min={0} className={inp("stock")} value={v.stock} onChange={(e) => f.set("stock", e.target.value)} /></Field>
        <Field label="Status">
          <select className="input" value={v.status} onChange={(e) => f.set("status", e.target.value as Product["status"])}><option>Active</option><option>Inactive</option></select>
        </Field>
        <div className="sm:col-span-2">
          <span className="mb-1 block text-sm font-medium text-slate-700">Product image</span>
          <div className="flex items-center gap-4">
            <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-lg border border-dashed border-slate-300 bg-slate-50">
              {v.image ? <img src={v.image} alt="Preview" className="h-full w-full object-cover" /> : <ImagePlus size={22} className="text-slate-400" />}
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50">
                <ImagePlus size={16} /> {v.image ? "Change image" : "Upload image"}
                <input type="file" accept="image/*" className="hidden" onChange={(e) => { void onImage(e.target.files?.[0]); e.target.value = ""; }} />
              </label>
              {v.image && <button type="button" className="text-left text-xs text-red-600 hover:underline" onClick={() => f.set("image", "")}>Remove image</button>}
              <span className="text-xs text-slate-500">JPG or PNG, any size – compressed automatically</span>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
