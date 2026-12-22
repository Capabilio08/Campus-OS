"use client";

import { useActionState, useState, useTransition } from "react";
import { ArrowRight, CheckCircle2, FileUp, Minus, Plus, Store, Upload, Wrench, X, XCircle } from "lucide-react";
import { Field, FormMessage, SubmitButton } from "./Form";
import type { FormState } from "@/lib/campus/auth";
import {
  adjustStoreQtyAction,
  convertQuotationToPrAction,
  createAssetWithProofAction,
  createMaintenanceWithProofAction,
  createPrWithProofAction,
  createStoreItemWithProofAction,
  createVendorAction,
  decideQuotationAction,
  submitQuotationAction,
  toggleVendorActiveAction,
  uploadInventoryProofAction,
} from "@/app/org/campus/inventory/actions";

interface Opt { id: string; name: string }

function FileInput({
  name,
  label,
  hint = "JPEG, PNG, or PDF · max 5 MB",
}: {
  name: string;
  label: string;
  hint?: string;
}) {
  return (
    <Field label={label} hint={hint}>
      <input
        type="file"
        name={name}
        accept="image/jpeg,image/png,application/pdf"
        className="o-input !py-2 !text-[12.5px] file:mr-3 file:rounded-lg file:border-0 file:bg-[#eef1fb] file:px-3 file:py-1 file:text-[12px] file:font-semibold file:text-[#0c1020]"
      />
    </Field>
  );
}

// ------------------------------------------------------------------ Add Vendor (moved from Finance -> Inventory)
export function AddVendorForm() {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<FormState, FormData>(createVendorAction, {});
  return (
    <div className="cos-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-lp-display text-[15.5px] font-semibold text-[var(--m-ink)]">Add vendor</h3>
          <p className="mt-0.5 text-[12.5px] text-[var(--m-muted)]">
            Manage approved equipment &amp; supply vendors here (shared with Finance expenses).
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--m-rule)] bg-[#fff] px-4 py-2 text-[12.5px] font-semibold text-[var(--m-ink)] hover:border-[var(--m-accent)]"
        >
          {open ? <X size={14} /> : <Store size={14} />}
          {open ? "Close" : "Add vendor"}
        </button>
      </div>
      {open && (
        <form action={action} className="mt-4 flex flex-col gap-4 border-t border-[var(--m-rule)] pt-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Vendor name *"><input name="name" required placeholder="Sri Sai Scientific Traders" className="o-input" /></Field>
            <Field label="Contact person"><input name="contactPerson" placeholder="Mr. Ramesh Kumar" className="o-input" /></Field>
            <Field label="Phone"><input name="phone" inputMode="tel" placeholder="9876543210" className="o-input" /></Field>
            <Field label="Email"><input name="email" type="email" placeholder="sales@vendor.com" className="o-input" /></Field>
            <Field label="GSTIN"><input name="gstin" placeholder="37AABCU9603R1ZM" className="o-input uppercase" /></Field>
            <FileInput name="proofFile" label="Vendor card / brochure / GST doc" />
            <Field label="Address" wide><input name="address" placeholder="Industrial estate, Vijayawada" className="o-input" /></Field>
          </div>
          <FormMessage state={state} />
          <div><SubmitButton pending={pending}>Save vendor</SubmitButton></div>
        </form>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Staff Quotation Upload -> Management Review
export function UploadQuotationForm({ vendors, departments }: { vendors: Opt[]; departments: Opt[] }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<FormState, FormData>(submitQuotationAction, {});
  return (
    <div className="cos-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-lp-display text-[15.5px] font-semibold text-[var(--m-ink)]">
            Upload staff quotation for management review
          </h3>
          <p className="mt-0.5 text-[12.5px] text-[var(--m-muted)]">
            Staff buying equipment outside can upload the vendor quotation photo/PDF so management decides whether to approve or reject.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--m-ink)] px-4 py-2 text-[12.5px] font-semibold text-[#fff] hover:bg-[var(--m-accent)]"
        >
          {open ? <X size={14} /> : <FileUp size={14} />}
          {open ? "Close" : "Upload quotation"}
        </button>
      </div>
      {open && (
        <form action={action} className="mt-4 flex flex-col gap-4 border-t border-[var(--m-rule)] pt-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Equipment / item name *"><input name="itemName" required placeholder="i7 Lab Workstation / Projector" className="o-input" /></Field>
            <Field label="Existing vendor">
              <select name="vendorId" defaultValue="" className="o-input">
                <option value="">Choose vendor (or type new →)</option>
                {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            </Field>
            <Field label="Or new vendor name"><input name="vendorName" placeholder="Outside shop / dealer name" className="o-input" /></Field>
            <Field label="Staff member who got quote *"><input name="submittedByName" required placeholder="Dr. Ravi / Lab Assistant" className="o-input" /></Field>
            <Field label="Department">
              <select name="departmentId" defaultValue="" className="o-input">
                <option value="">General / All</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </Field>
            <Field label="Category">
              <select name="category" defaultValue="equipment" className="o-input">
                <option value="equipment">Lab Equipment</option>
                <option value="computers">Computers / IT</option>
                <option value="furniture">Furniture</option>
                <option value="electrical">Electrical</option>
                <option value="consumables">Consumables</option>
                <option value="other">Other</option>
              </select>
            </Field>
            <Field label="Quantity *"><input name="quantity" type="number" min={1} defaultValue={1} required className="o-input" /></Field>
            <Field label="Unit price (₹) *"><input name="unitPrice" type="number" min={0} step="0.01" required placeholder="45000" className="o-input" /></Field>
            <FileInput name="proofFile" label="Quotation photo / PDF proof" />
            <Field label="Details / notes" wide><input name="notes" placeholder="Warranty terms, delivery time, comparison note" className="o-input" /></Field>
          </div>
          <FormMessage state={state} />
          <div><SubmitButton pending={pending}>Submit to management</SubmitButton></div>
        </form>
      )}
    </div>
  );
}

export function QuotationDecisionBar({ quotationId, status }: { quotationId: string; status: string }) {
  const [remark, setRemark] = useState("");
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);

  if (status === "converted") return null;

  if (status === "approved") {
    return (
      <div className="flex flex-col gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() => start(async () => { const r = await convertQuotationToPrAction(quotationId); setMsg(r.ok ?? r.error ?? null); })}
          className="inline-flex w-fit items-center gap-1.5 rounded-lg bg-[#4361ee] px-3 py-1.5 text-[12px] font-semibold text-[#fff] hover:opacity-90 disabled:opacity-50"
        >
          Convert to Purchase Request <ArrowRight size={13} aria-hidden="true" />
        </button>
        {msg && <span className="text-[11px] text-[#0c1020]">{msg}</span>}
      </div>
    );
  }

  if (status === "rejected") return null;

  return (
    <div className="flex flex-col gap-2">
      <input
        value={remark}
        onChange={(e) => setRemark(e.target.value)}
        placeholder="Optional management remark…"
        className="o-input !py-1.5 !text-[12px]"
      />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() => start(async () => { const r = await decideQuotationAction(quotationId, "approved", remark); setMsg(r.ok ?? r.error ?? null); })}
          className="inline-flex items-center gap-1 rounded-lg bg-[#4361ee] px-3 py-1.5 text-[11.5px] font-semibold text-[#fff] hover:opacity-90 disabled:opacity-50"
        >
          <CheckCircle2 size={12.5} aria-hidden="true" /> Approve
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => start(async () => { const r = await decideQuotationAction(quotationId, "rejected", remark); setMsg(r.ok ?? r.error ?? null); })}
          className="inline-flex items-center gap-1 rounded-lg border border-[#f4c7c4] bg-[#fff] px-3 py-1.5 text-[11.5px] font-semibold text-[#b42318] hover:bg-[#fdeeee] disabled:opacity-50"
        >
          <XCircle size={12.5} aria-hidden="true" /> Reject
        </button>
      </div>
      {msg && <span className="text-[11px] font-medium text-[#0c1020]">{msg}</span>}
    </div>
  );
}

export function VendorActiveToggle({ vendorId, active }: { vendorId: string; active: boolean }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => start(async () => { await toggleVendorActiveAction(vendorId, !active); })}
      className="text-[11.5px] font-semibold text-[var(--m-muted)] hover:text-[var(--m-ink)] disabled:opacity-50"
    >
      {active ? "Pause vendor" : "Reactivate"}
    </button>
  );
}

// ------------------------------------------------------------------ PR / Store / Asset / Maintenance Forms with Photo/Proof Upload
export function NewPrProofForm({ vendors, departments }: { vendors: Opt[]; departments: Opt[] }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<FormState, FormData>(createPrWithProofAction, {});
  return (
    <div className="cos-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-lp-display text-[15.5px] font-semibold text-[var(--m-ink)]">Raise purchase request</h3>
          <p className="mt-0.5 text-[12.5px] text-[var(--m-muted)]">Attach quotation or bill proof. Marking a request Received auto-tags it in Assets.</p>
        </div>
        <button type="button" onClick={() => setOpen((v) => !v)} className="inline-flex items-center gap-1.5 rounded-full bg-[var(--m-ink)] px-4 py-2 text-[12.5px] font-semibold text-[#fff] hover:bg-[var(--m-accent)]">
          {open ? <X size={14} /> : <Plus size={14} />}
          {open ? "Close" : "New request"}
        </button>
      </div>
      {open && (
        <form action={action} className="mt-4 flex flex-col gap-4 border-t border-[var(--m-rule)] pt-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Item name *"><input name="itemName" required placeholder="Oscilloscope / Lab Chairs" className="o-input" /></Field>
            <Field label="Department"><select name="departmentId" defaultValue="" className="o-input"><option value="">All / General</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
            <Field label="Vendor"><select name="vendorId" defaultValue="" className="o-input"><option value="">Unassigned</option>{vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>
            <Field label="Quantity *"><input name="quantity" type="number" min={1} defaultValue={1} required className="o-input" /></Field>
            <Field label="Estimated cost (₹) *"><input name="estimatedCost" type="number" min={0} step="0.01" defaultValue={0} required className="o-input" /></Field>
            <FileInput name="proofFile" label="Quotation / bill proof" />
            <Field label="Justification" wide><input name="justification" placeholder="Required for Lab 2 expansion" className="o-input" /></Field>
          </div>
          <FormMessage state={state} />
          <div><SubmitButton pending={pending}>Submit request</SubmitButton></div>
        </form>
      )}
    </div>
  );
}

export function NewStoreProofForm() {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<FormState, FormData>(createStoreItemWithProofAction, {});
  return (
    <div className="cos-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-lp-display text-[15.5px] font-semibold text-[var(--m-ink)]">Add store item with photo</h3>
          <p className="mt-0.5 text-[12.5px] text-[var(--m-muted)]">Upload item photo proof so staff immediately verify what is in stock.</p>
        </div>
        <button type="button" onClick={() => setOpen((v) => !v)} className="inline-flex items-center gap-1.5 rounded-full bg-[var(--m-ink)] px-4 py-2 text-[12.5px] font-semibold text-[#fff] hover:bg-[var(--m-accent)]">
          {open ? <X size={14} /> : <Plus size={14} />}
          {open ? "Close" : "Add item"}
        </button>
      </div>
      {open && (
        <form action={action} className="mt-4 flex flex-col gap-4 border-t border-[var(--m-rule)] pt-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="SKU *"><input name="sku" required placeholder="LAB-CH-01" className="o-input uppercase" /></Field>
            <Field label="Item name *"><input name="name" required placeholder="A4 Paper Rim / HDMI Cables" className="o-input" /></Field>
            <Field label="Category *"><input name="category" required placeholder="Stationery / Lab" className="o-input" /></Field>
            <Field label="Unit"><input name="unit" defaultValue="pcs" className="o-input" /></Field>
            <Field label="Qty in stock"><input name="qtyInStock" type="number" min={0} defaultValue={0} className="o-input" /></Field>
            <Field label="Reorder alert level"><input name="reorderLevel" type="number" min={0} defaultValue={5} className="o-input" /></Field>
            <Field label="Store location"><input name="location" placeholder="Central Store · Rack B2" className="o-input" /></Field>
            <FileInput name="proofFile" label="Item photo proof" />
          </div>
          <FormMessage state={state} />
          <div><SubmitButton pending={pending}>Save item</SubmitButton></div>
        </form>
      )}
    </div>
  );
}

export function StockStepper({ itemId }: { itemId: string }) {
  const [pending, start] = useTransition();
  return (
    <div className="flex items-center gap-1">
      <button type="button" disabled={pending} aria-label="Remove 1 from stock" onClick={() => start(async () => { await adjustStoreQtyAction(itemId, -1); })} className="grid h-7 w-7 place-items-center rounded-lg border border-[var(--m-rule)] bg-[#fff] text-[var(--m-ink)] hover:border-[#b42318] hover:text-[#b42318] disabled:opacity-50"><Minus size={13} /></button>
      <button type="button" disabled={pending} aria-label="Add 1 to stock" onClick={() => start(async () => { await adjustStoreQtyAction(itemId, 1); })} className="grid h-7 w-7 place-items-center rounded-lg border border-[var(--m-rule)] bg-[#fff] text-[var(--m-ink)] hover:border-[#4361ee] hover:text-[#4361ee] disabled:opacity-50"><Plus size={13} /></button>
      <button type="button" disabled={pending} onClick={() => start(async () => { await adjustStoreQtyAction(itemId, 10); })} className="rounded-lg border border-[var(--m-rule)] bg-[#fff] px-2 py-1 text-[11px] font-semibold text-[#0c1020] hover:border-[#4361ee] disabled:opacity-50">+10</button>
    </div>
  );
}

export function NewAssetProofForm({ vendors, departments }: { vendors: Opt[]; departments: Opt[] }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<FormState, FormData>(createAssetWithProofAction, {});
  return (
    <div className="cos-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-lp-display text-[15.5px] font-semibold text-[var(--m-ink)]">Tag asset with photo &amp; invoice proof</h3>
          <p className="mt-0.5 text-[12.5px] text-[var(--m-muted)]">Generates a unique scannable QR Asset Tag and attaches photo, serial number, warranty, and invoice.</p>
        </div>
        <button type="button" onClick={() => setOpen((v) => !v)} className="inline-flex items-center gap-1.5 rounded-full bg-[var(--m-ink)] px-4 py-2 text-[12.5px] font-semibold text-[#fff] hover:bg-[var(--m-accent)]">
          {open ? <X size={14} /> : <Plus size={14} />}
          {open ? "Close" : "Tag asset"}
        </button>
      </div>
      {open && (
        <form action={action} className="mt-4 flex flex-col gap-4 border-t border-[var(--m-rule)] pt-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Asset tag *"><input name="assetTag" required placeholder="AST-CSE-042" className="o-input uppercase" /></Field>
            <Field label="Asset name *"><input name="name" required placeholder="Dell OptiPlex 7010" className="o-input" /></Field>
            <Field label="Category *"><input name="category" required placeholder="Computers / Lab" className="o-input" /></Field>
            <Field label="Serial number"><input name="serialNo" placeholder="SN-987654321" className="o-input" /></Field>
            <Field label="Location"><input name="location" placeholder="CSE Lab 2 · Desk 14" className="o-input" /></Field>
            <Field label="Department"><select name="departmentId" defaultValue="" className="o-input"><option value="">General</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
            <Field label="Vendor"><select name="vendorId" defaultValue="" className="o-input"><option value="">Unassigned</option>{vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>
            <Field label="Purchase cost (₹)"><input name="purchaseCost" type="number" min={0} step="0.01" defaultValue={0} className="o-input" /></Field>
            <Field label="Warranty until"><input name="warrantyUntil" type="date" className="o-input" /></Field>
            <Field label="Purchased on"><input name="purchasedOn" type="date" className="o-input" /></Field>
            <FileInput name="photoFile" label="Equipment photo proof" />
            <FileInput name="invoiceFile" label="Invoice / warranty PDF/photo" />
          </div>
          <FormMessage state={state} />
          <div><SubmitButton pending={pending}>Tag asset</SubmitButton></div>
        </form>
      )}
    </div>
  );
}

export function NewMaintenanceProofForm({ assets }: { assets: { id: string; label: string }[] }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<FormState, FormData>(createMaintenanceWithProofAction, {});
  return (
    <div className="cos-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-lp-display text-[15.5px] font-semibold text-[var(--m-ink)]">Log repair / maintenance with proof</h3>
          <p className="mt-0.5 text-[12.5px] text-[var(--m-muted)]">Attach before/after photo or vendor repair bill as proof of service.</p>
        </div>
        <button type="button" onClick={() => setOpen((v) => !v)} className="inline-flex items-center gap-1.5 rounded-full bg-[var(--m-ink)] px-4 py-2 text-[12.5px] font-semibold text-[#fff] hover:bg-[var(--m-accent)]">
          {open ? <X size={14} /> : <Wrench size={14} />}
          {open ? "Close" : "Log ticket"}
        </button>
      </div>
      {open && (
        <form action={action} className="mt-4 flex flex-col gap-4 border-t border-[var(--m-rule)] pt-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Asset *">
              <select name="assetId" required defaultValue="" className="o-input">
                <option value="" disabled>Select asset…</option>
                {assets.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
              </select>
            </Field>
            <Field label="Service vendor"><input name="vendorName" placeholder="Authorised service centre" className="o-input" /></Field>
            <Field label="Estimated / bill cost (₹)"><input name="cost" type="number" min={0} step="0.01" defaultValue={0} className="o-input" /></Field>
            <Field label="Proof type">
              <select name="proofKind" defaultValue="before_photo" className="o-input">
                <option value="before_photo">Before repair photo</option>
                <option value="after_photo">After repair photo</option>
                <option value="invoice">Service bill / invoice</option>
                <option value="receipt">Payment receipt</option>
              </select>
            </Field>
            <FileInput name="proofFile" label="Upload proof photo / PDF" />
            <Field label="Issue details *" wide><input name="issue" required placeholder="Projector lamp flickers and shuts down" className="o-input" /></Field>
          </div>
          <FormMessage state={state} />
          <div><SubmitButton pending={pending}>Log ticket</SubmitButton></div>
        </form>
      )}
    </div>
  );
}

/** Compact inline proof uploader shown on any inventory, vendor, quotation, store, asset, or maintenance card. */
export function ProofUploader({
  entityType,
  entityId,
  defaultKind = "photo",
}: {
  entityType: "quotation" | "purchase_request" | "store_item" | "asset" | "maintenance" | "vendor";
  entityId: string;
  defaultKind?: "photo" | "quotation" | "invoice" | "warranty" | "receipt" | "before_photo" | "after_photo" | "other";
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<FormState, FormData>(uploadInventoryProofAction, {});

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex w-fit items-center gap-1 rounded-lg border border-[var(--m-rule)] bg-[#fff] px-2.5 py-1 text-[11px] font-semibold text-[var(--m-ink)] hover:border-[var(--m-accent)]"
      >
        <Upload size={11.5} aria-hidden="true" />
        Add proof
      </button>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-2 rounded-xl border border-[var(--m-rule)] bg-[#faf9f5] p-3">
      <input type="hidden" name="entityType" value={entityType} />
      <input type="hidden" name="entityId" value={entityId} />
      <select name="proofKind" defaultValue={defaultKind} className="o-input !py-1.5 !text-[12px]">
        <option value="photo">Photo</option>
        <option value="quotation">Quotation</option>
        <option value="invoice">Invoice / Bill</option>
        <option value="warranty">Warranty card</option>
        <option value="receipt">Receipt</option>
        <option value="before_photo">Before repair</option>
        <option value="after_photo">After repair</option>
      </select>
      <input type="file" name="file" required accept="image/jpeg,image/png,application/pdf" className="text-[11.5px]" />
      <FormMessage state={state} />
      <div className="flex items-center gap-2">
        <button type="submit" disabled={pending} className="rounded-lg bg-[var(--m-ink)] px-3 py-1 text-[11.5px] font-semibold text-[#fff] disabled:opacity-50">
          {pending ? "Uploading…" : "Upload"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="text-[11px] font-medium text-[var(--m-muted)]">Cancel</button>
      </div>
    </form>
  );
}
