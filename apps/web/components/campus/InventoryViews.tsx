import "./research.css";
import "./inventory.css";
import { FileText, Image as ImageIcon, ShieldAlert, ShieldCheck, Store } from "lucide-react";
import { campusQueryParams } from "@/lib/campus/db";
import { Pill } from "@/components/org/ui";
import { tintStyle } from "./Cards";
import { OpsActionBtn } from "./OpsFormPanel";
import { QrCodeImage } from "./QrCodeImage";
import { resolveMaintenanceAction, updatePurchaseStatusAction } from "@/app/org/campus/ops-actions";
import {
  AddVendorForm,
  NewAssetProofForm,
  NewMaintenanceProofForm,
  NewPrProofForm,
  NewStoreProofForm,
  ProofUploader,
  QuotationDecisionBar,
  StockStepper,
  UploadQuotationForm,
  VendorActiveToggle,
} from "./InventoryForms";

const Empty = ({ title, body }: { title: string; body: string }) => (
  <div className="cos-card border-dashed px-6 py-12 text-center">
    <p className="font-lp-display text-[15px] font-semibold text-[var(--m-ink)]">{title}</p>
    <p className="mx-auto mt-1 text-[13px] text-[var(--m-muted)]">{body}</p>
  </div>
);

const inr = (v: unknown) => `₹${Number(v ?? 0).toLocaleString("en-IN")}`;
const pretty = (s: string) => s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const fmtDate = (d: Date | string | null) => {
  if (!d) return "—";
  const dt = new Date(d);
  return Number.isNaN(dt.getTime()) ? String(d) : dt.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
};

interface ProofRow {
  id: string;
  entity_type: string;
  entity_id: string;
  proof_kind: string;
  file_name: string;
  mime_type: string;
}

async function loadProofMap(collegeId: string, entityType: string): Promise<Map<string, ProofRow[]>> {
  const rows = await campusQueryParams<ProofRow>(
    `select id, entity_type, entity_id, proof_kind, file_name, mime_type
       from campus_ops.inventory_proofs
      where college_id=$1 and entity_type=$2
      order by created_at desc`,
    [collegeId, entityType]
  );
  const map = new Map<string, ProofRow[]>();
  for (const r of rows) {
    const arr = map.get(r.entity_id) ?? [];
    arr.push(r);
    map.set(r.entity_id, arr);
  }
  return map;
}

function ProofStrip({ proofs }: { proofs: ProofRow[] }) {
  if (proofs.length === 0) {
    return (
      <span className="inline-flex w-fit items-center gap-1 rounded-full border border-[#f5d8aa] bg-[#fef4e6] px-2 py-0.5 text-[10.5px] font-semibold text-[#a14b07]">
        <ShieldAlert size={11} aria-hidden="true" />
        No proof uploaded
      </span>
    );
  }
  const firstImg = proofs.find((p) => p.mime_type.startsWith("image/"));
  return (
    <div className="flex flex-col gap-2">
      {firstImg && (
        <a
          href={`/api/campus/inventory/proofs/${firstImg.id}`}
          target="_blank"
          rel="noopener noreferrer"
          className="block overflow-hidden rounded-xl border border-[var(--m-rule)] bg-[#faf9f5]"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`/api/campus/inventory/proofs/${firstImg.id}`}
            alt={firstImg.file_name}
            className="h-36 w-full object-cover transition-transform hover:scale-[1.02]"
          />
        </a>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1 rounded-full border border-[#cfd6f7] bg-[#eef1fb] px-2 py-0.5 text-[10.5px] font-semibold text-[#0c1020]">
          <ShieldCheck size={11} aria-hidden="true" />
          {proofs.length} {proofs.length === 1 ? "proof" : "proofs"}
        </span>
        {proofs.map((p) => (
          <a
            key={p.id}
            href={`/api/campus/inventory/proofs/${p.id}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--m-rule)] bg-[#fff] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--m-ink)] hover:border-[var(--m-accent)]"
          >
            {p.mime_type.startsWith("image/") ? <ImageIcon size={11} aria-hidden="true" /> : <FileText size={11} aria-hidden="true" />}
            {pretty(p.proof_kind)}
          </a>
        ))}
      </div>
    </div>
  );
}

/** Proof-first Inventory, Assets, Vendors & Quotations module (100% cards). */
export async function InventoryBoards({ collegeId, view, canEdit }: { collegeId: string; view: string; canEdit: boolean }) {
  const [depts, vendors] = await Promise.all([
    campusQueryParams<{ id: string; name: string }>("select id, name from acad.departments where college_id=$1 order by name", [collegeId]),
    campusQueryParams<{
      id: string;
      name: string;
      contact_person: string | null;
      phone: string | null;
      email: string | null;
      gstin: string | null;
      address: string | null;
      active: boolean;
      expenses_count: string;
      spent: string;
      quotes_count: string;
    }>(
      `select v.id, v.name, v.contact_person, v.phone, v.email, v.gstin, v.address, v.active,
              (select count(*) from fin.expenses e where e.vendor_id=v.id and e.status in ('submitted','approved','paid'))::text expenses_count,
              (select coalesce(sum(coalesce(e.paid_amount, e.approved_amount, e.estimated_amount)),0) from fin.expenses e where e.vendor_id=v.id and e.status in ('approved','paid'))::text spent,
              (select count(*) from campus_ops.vendor_quotations q where q.vendor_id=v.id)::text quotes_count
         from fin.vendors v
        where v.college_id=$1
        order by v.active desc, v.name`,
      [collegeId]
    ),
  ]);

  const vendorOpts = vendors.filter((v) => v.active).map((v) => ({ id: v.id, name: v.name }));

  // ------------------------------------------------------------------ Vendors & Quotations (moved from Finance!)
  if (view === "vendors") {
    const [quotes, qProofs, vProofs] = await Promise.all([
      campusQueryParams<{
        id: string;
        quote_no: string;
        vendor_name: string;
        item_name: string;
        category: string;
        department: string | null;
        quantity: number;
        unit_price: string;
        total_amount: string;
        submitted_by_name: string;
        notes: string | null;
        status: string;
        management_note: string | null;
        decided_by_name: string | null;
        created_at: Date;
      }>(
        `select q.id, q.quote_no, q.vendor_name, q.item_name, q.category, d.name department,
                q.quantity, q.unit_price::text, q.total_amount::text, q.submitted_by_name,
                q.notes, q.status, q.management_note, q.decided_by_name, q.created_at
           from campus_ops.vendor_quotations q
           left join acad.departments d on d.id=q.department_id
          where q.college_id=$1
          order by (q.status='pending') desc, q.created_at desc`,
        [collegeId]
      ),
      loadProofMap(collegeId, "quotation"),
      loadProofMap(collegeId, "vendor"),
    ]);

    return (
      <div className="flex flex-col gap-6" style={tintStyle("inventory")}>
        {canEdit && (
          <div className="grid gap-4 lg:grid-cols-2">
            <UploadQuotationForm vendors={vendorOpts} departments={depts} />
            <AddVendorForm />
          </div>
        )}

        {/* Staff Quotations for Management Review */}
        <section className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-lp-display text-[17px] font-semibold text-[var(--m-ink)]">
              Staff quotations &amp; management decisions ({quotes.length})
            </h2>
            <Pill tone={quotes.some((q) => q.status === "pending") ? "warn" : "ok"}>
              {quotes.filter((q) => q.status === "pending").length} pending review
            </Pill>
          </div>
          {quotes.length === 0 ? (
            <Empty
              title="No quotations uploaded yet"
              body="When staff collect equipment quotes outside, upload the PDF/photo quotation above for management approval."
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {quotes.map((q) => {
                const proofs = qProofs.get(q.id) ?? [];
                return (
                  <article key={q.id} className="cos-card flex h-full flex-col gap-3 p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="cos-mono text-[10.5px] font-semibold text-[var(--m-muted)]">{q.quote_no}</span>
                        <h3 className="truncate font-lp-display text-[15.5px] font-semibold text-[var(--m-ink)]">{q.item_name}</h3>
                        <p className="truncate text-[12px] text-[var(--m-muted)]">
                          {q.vendor_name}{q.department ? ` · ${q.department}` : ""}
                        </p>
                      </div>
                      <Pill tone={q.status === "approved" || q.status === "converted" ? "ok" : q.status === "rejected" ? "bad" : "warn"}>
                        {pretty(q.status)}
                      </Pill>
                    </div>
                    <div className="flex items-baseline justify-between rounded-xl border border-[var(--m-rule)] bg-[#faf9f5] px-3.5 py-2.5">
                      <span className="text-[12px] text-[var(--m-muted)]">
                        {q.quantity} × {inr(q.unit_price)}
                      </span>
                      <span className="cos-num text-[18px] text-[var(--m-ink)]">{inr(q.total_amount)}</span>
                    </div>
                    <p className="text-[12px] text-[var(--m-muted)]">
                      Submitted by <strong className="text-[var(--m-ink)]">{q.submitted_by_name}</strong> · {fmtDate(q.created_at)}
                    </p>
                    {q.notes && <p className="text-[12.5px] text-[var(--m-ink)]">{q.notes}</p>}
                    <ProofStrip proofs={proofs} />
                    {q.management_note && (
                      <p className="rounded-lg bg-[#f4f2ec] px-3 py-1.5 text-[12px] text-[var(--m-ink)]">
                        <strong>Management:</strong> {q.management_note}
                        {q.decided_by_name ? ` (${q.decided_by_name})` : ""}
                      </p>
                    )}
                    {canEdit && (
                      <div className="mt-auto flex flex-col gap-2.5 border-t border-[var(--m-rule)] pt-3">
                        <ProofUploader entityType="quotation" entityId={q.id} defaultKind="quotation" />
                        <QuotationDecisionBar quotationId={q.id} status={q.status} />
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Vendors Directory Cards */}
        <section className="flex flex-col gap-3">
          <h2 className="font-lp-display text-[17px] font-semibold text-[var(--m-ink)]">
            Registered vendors ({vendors.length})
          </h2>
          {vendors.length === 0 ? (
            <Empty title="No vendors registered yet" body="Add vendors here—they automatically link to Purchase Requests, Assets, and Finance expenses." />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {vendors.map((v) => {
                const proofs = vProofs.get(v.id) ?? [];
                return (
                  <article key={v.id} className="cos-card flex h-full flex-col gap-3 p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-start gap-2.5">
                        <span className="cos-chip h-10 w-10 shrink-0 rounded-[10px]">
                          <Store size={18} aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <h3 className="truncate font-lp-display text-[15.5px] font-semibold text-[var(--m-ink)]">{v.name}</h3>
                          <p className="truncate text-[12px] text-[var(--m-muted)]">{v.contact_person ?? "No contact person"}</p>
                        </div>
                      </div>
                      <Pill tone={v.active ? "ok" : "neutral"}>{v.active ? "Active" : "Paused"}</Pill>
                    </div>
                    <dl className="grid grid-cols-2 gap-2 text-[12px]">
                      <div><dt className="text-[var(--m-off)]">Phone</dt><dd className="cos-mono text-[var(--m-ink)]">{v.phone ?? "—"}</dd></div>
                      <div><dt className="text-[var(--m-off)]">GSTIN</dt><dd className="cos-mono text-[var(--m-ink)]">{v.gstin ?? "—"}</dd></div>
                      <div><dt className="text-[var(--m-off)]">Quotations</dt><dd className="cos-num text-[var(--m-ink)]">{v.quotes_count}</dd></div>
                      <div><dt className="text-[var(--m-off)]">Total spent</dt><dd className="cos-num text-[#0c1020]">{inr(v.spent)}</dd></div>
                    </dl>
                    {proofs.length > 0 && <ProofStrip proofs={proofs} />}
                    {canEdit && (
                      <div className="mt-auto flex items-center justify-between gap-2 border-t border-[var(--m-rule)] pt-3">
                        <ProofUploader entityType="vendor" entityId={v.id} defaultKind="other" />
                        <VendorActiveToggle vendorId={v.id} active={v.active} />
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    );
  }

  // ------------------------------------------------------------------ Stores & Stock (with Photo Proofs & Quick Stock Stepper)
  if (view === "stores") {
    const [items, proofs] = await Promise.all([
      campusQueryParams<{ id: string; sku: string; name: string; category: string; unit: string; qty_in_stock: number; reorder_level: number; location: string | null; last_verified_on: Date | null }>(
        "select id, sku, name, category, unit, qty_in_stock, reorder_level, location, last_verified_on from campus_ops.store_items where college_id=$1 order by (qty_in_stock<=reorder_level) desc, name",
        [collegeId]
      ),
      loadProofMap(collegeId, "store_item"),
    ]);
    return (
      <div className="flex flex-col gap-5" style={tintStyle("inventory")}>
        {canEdit && <NewStoreProofForm />}
        {items.length === 0 ? <Empty title="Store catalogue is empty" body="Add consumables and spare parts with photo proofs above." /> : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {items.map((x) => {
              const low = x.qty_in_stock <= x.reorder_level;
              const pList = proofs.get(x.id) ?? [];
              return (
                <article key={x.id} className="cos-card flex h-full flex-col gap-3 p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="cos-mono text-[10.5px] font-semibold text-[var(--m-muted)]">{x.sku}</span>
                      <h3 className="truncate font-lp-display text-[15.5px] font-semibold text-[var(--m-ink)]">{x.name}</h3>
                    </div>
                    <Pill tone={low ? "bad" : "ok"}>{low ? "Low stock" : "In stock"}</Pill>
                  </div>
                  <ProofStrip proofs={pList} />
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--m-rule)] bg-[#faf9f5] px-3.5 py-2.5">
                    <div>
                      <p className="cos-num text-[22px] leading-none text-[var(--m-ink)]">
                        {x.qty_in_stock} <span className="text-[12px] font-normal text-[var(--m-muted)]">{x.unit}</span>
                      </p>
                      <p className="mt-1 text-[11px] text-[var(--m-muted)]">Reorder at {x.reorder_level}{x.location ? ` · ${x.location}` : ""}</p>
                    </div>
                    {canEdit && <StockStepper itemId={x.id} />}
                  </div>
                  <div className="iv-level" data-low={low} title={`${x.qty_in_stock} in stock, reorder at ${x.reorder_level}`}><i style={{ width: `${Math.min(100, Math.round((100 * x.qty_in_stock) / Math.max(1, x.reorder_level * 3)))}%` }} /><u style={{ left: `${Math.round(100 / 3)}%` }} /></div>
                  {canEdit && (
                    <div className="mt-auto flex items-center justify-between gap-2 border-t border-[var(--m-rule)] pt-3">
                      <span className="cos-mono text-[10.5px] text-[var(--m-off)]">Verified {fmtDate(x.last_verified_on)}</span>
                      <ProofUploader entityType="store_item" entityId={x.id} defaultKind="photo" />
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // ------------------------------------------------------------------ Assets (QR Asset Tag + Photo + Invoice + Warranty Proof)
  if (view === "assets") {
    const [assets, proofs] = await Promise.all([
      campusQueryParams<{ id: string; asset_tag: string; name: string; category: string; serial_no: string | null; location: string | null; purchase_cost: string; purchased_on: Date | null; warranty_until: Date | null; warranty_days: number | null; status: string; department: string | null; vendor: string | null }>(
        `select a.id, a.asset_tag, a.name, a.category, a.serial_no, a.location, a.purchase_cost::text, a.purchased_on, a.warranty_until, (a.warranty_until - current_date)::int warranty_days, a.status, d.name department, v.name vendor
           from campus_ops.assets a
           left join acad.departments d on d.id=a.department_id
           left join fin.vendors v on v.id=a.vendor_id
          where a.college_id=$1
          order by a.created_at desc`,
        [collegeId]
      ),
      loadProofMap(collegeId, "asset"),
    ]);
    const verifiedCount = assets.filter((a) => (proofs.get(a.id)?.length ?? 0) > 0).length;
    return (
      <div className="flex flex-col gap-5" style={tintStyle("inventory")}>
        {canEdit && <NewAssetProofForm vendors={vendorOpts} departments={depts} />}
        {assets.length > 0 && (
          <div className="cos-card flex flex-wrap items-center gap-2 px-5 py-3 text-[12.5px]">
            <Pill tone="ok">{verifiedCount} with proof</Pill>
            <Pill tone={assets.length - verifiedCount > 0 ? "warn" : "neutral"}>{assets.length - verifiedCount} missing proof</Pill>
            <span className="ml-auto cos-mono text-[11.5px] font-semibold text-[var(--m-ink)]">
              Proof coverage: {Math.round((verifiedCount / assets.length) * 100)}%
            </span>
          </div>
        )}
        {assets.length === 0 ? <Empty title="No assets tagged yet" body="Tag computers, lab equipment, or furniture above with photo & invoice proofs." /> : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {assets.map((a) => {
              const pList = proofs.get(a.id) ?? [];
              return (
                <article key={a.id} className="cos-card flex h-full flex-col gap-3 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <span className="cos-mono rounded bg-[var(--m-ground)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--t-fg)]">{a.asset_tag}</span>
                      <h3 className="mt-1.5 truncate font-lp-display text-[15.5px] font-semibold text-[var(--m-ink)]">{a.name}</h3>
                      <p className="truncate text-[12px] text-[var(--m-muted)]">
                        {a.category}{a.department ? ` · ${a.department}` : ""}
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5"><Pill tone={a.status === "in_use" ? "ok" : "warn"}>{pretty(a.status)}</Pill>{a.warranty_days != null && (a.warranty_days < 0 ? <Pill tone="bad">Warranty ended</Pill> : a.warranty_days <= 90 ? <Pill tone="warn">Warranty ends soon</Pill> : <Pill tone="info">Under warranty</Pill>)}</div>
                    </div>
                    <QrCodeImage value={`ASSET:${a.asset_tag}`} size={72} label={`Asset QR ${a.asset_tag}`} />
                  </div>
                  <ProofStrip proofs={pList} />
                  <dl className="grid grid-cols-2 gap-2 text-[11.5px]">
                    <div><dt className="text-[var(--m-off)]">Value</dt><dd className="cos-num text-[var(--m-ink)]">{inr(a.purchase_cost)}</dd></div>
                    <div><dt className="text-[var(--m-off)]">Serial no.</dt><dd className="cos-mono truncate text-[var(--m-ink)]">{a.serial_no ?? "—"}</dd></div>
                    <div><dt className="text-[var(--m-off)]">Location</dt><dd className="truncate text-[var(--m-ink)]">{a.location ?? "—"}</dd></div>
                    <div><dt className="text-[var(--m-off)]">Warranty till</dt><dd className="cos-mono text-[var(--m-ink)]">{fmtDate(a.warranty_until)}</dd></div>
                  </dl>
                  {canEdit && (
                    <div className="mt-auto flex items-center justify-between gap-2 border-t border-[var(--m-rule)] pt-3">
                      <span className="truncate text-[11px] text-[var(--m-muted)]">{a.vendor ?? "No vendor linked"}</span>
                      <ProofUploader entityType="asset" entityId={a.id} defaultKind="photo" />
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // ------------------------------------------------------------------ Maintenance (with Before/After/Invoice Proof)
  if (view === "maintenance") {
    const [assetsList, tickets, proofs] = await Promise.all([
      campusQueryParams<{ id: string; asset_tag: string; name: string }>("select id, asset_tag, name from campus_ops.assets where college_id=$1 order by name", [collegeId]),
      campusQueryParams<{ id: string; asset_id: string; asset_tag: string; asset_name: string; issue: string; vendor_name: string | null; cost: string; status: string; reported_on: Date; resolved_on: Date | null }>(
        `select m.id, m.asset_id, a.asset_tag, a.name asset_name, m.issue, m.vendor_name, m.cost::text, m.status, m.reported_on, m.resolved_on
           from campus_ops.asset_maintenance m join campus_ops.assets a on a.id=m.asset_id
          where m.college_id=$1 order by (m.status<>'resolved') desc, m.reported_on desc`,
        [collegeId]
      ),
      loadProofMap(collegeId, "maintenance"),
    ]);
    return (
      <div className="flex flex-col gap-5" style={tintStyle("inventory")}>
        {canEdit && assetsList.length > 0 && (
          <NewMaintenanceProofForm assets={assetsList.map((a) => ({ id: a.id, label: `${a.asset_tag} — ${a.name}` }))} />
        )}
        {tickets.length === 0 ? <Empty title="No maintenance tickets" body={assetsList.length === 0 ? "Tag an asset first before logging maintenance." : "All assets are running smoothly."} /> : (
          <div className="rp-lanes">
            {([["open", "Reported"], ["in_progress", "In progress"], ["resolved", "Resolved"]] as const).map(([k, label]) => {
              const list = tickets.filter((t) => (k === "open" ? t.status !== "resolved" && t.status !== "in_progress" : t.status === k));
              return (
                <section key={k} className="rp-lane" data-t={k === "resolved" ? "granted" : k === "in_progress" ? "sanctioned" : "on_hold"}><header><b>{label}</b><em>{list.length}</em></header>
                  {list.length === 0 ? <p className="rp-none">None</p> : list.map((t) => (
              <article key={t.id} className="cos-card flex flex-col gap-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="cos-mono text-[10.5px] font-semibold text-[var(--m-muted)]">{t.asset_tag}</span>
                    <h3 className="truncate font-lp-display text-[15.5px] font-semibold text-[var(--m-ink)]">{t.asset_name}</h3>
                  </div>
                  <Pill tone={t.status === "resolved" ? "ok" : "warn"}>{pretty(t.status)}</Pill>
                </div>
                <p className="text-[13px] text-[var(--m-muted)]">{t.issue}</p>
                <ProofStrip proofs={proofs.get(t.id) ?? []} />
                <p className="cos-mono text-[11.5px] text-[var(--m-ink)]">{inr(t.cost)}{t.vendor_name ? ` · ${t.vendor_name}` : ""} · {fmtDate(t.reported_on)}</p>
                {canEdit && (
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-[var(--m-rule)] pt-3">
                    <ProofUploader entityType="maintenance" entityId={t.id} defaultKind="after_photo" />
                    {t.status !== "resolved" && (
                      <OpsActionBtn label="Mark resolved" tone="primary" onAct={resolveMaintenanceAction.bind(null, t.id, t.asset_id)} />
                    )}
                  </div>
                )}
              </article>
                  ))}
                </section>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // ------------------------------------------------------------------ Purchase Requests Default Tab
  const [prs, prProofs] = await Promise.all([
    campusQueryParams<{ id: string; request_no: string; item_name: string; department: string | null; vendor: string | null; quantity: number; estimated_cost: string; status: string; justification: string | null }>(
      `select r.id, r.request_no, r.item_name, d.name department, v.name vendor, r.quantity, r.estimated_cost::text, r.status, r.justification
         from campus_ops.purchase_requests r
         left join acad.departments d on d.id=r.department_id
         left join fin.vendors v on v.id=r.vendor_id
        where r.college_id=$1
        order by r.created_at desc`,
      [collegeId]
    ),
    loadProofMap(collegeId, "purchase_request"),
  ]);

  return (
    <div className="flex flex-col gap-5" style={tintStyle("inventory")}>
      {canEdit && <NewPrProofForm vendors={vendorOpts} departments={depts} />}
      {prs.length === 0 ? <Empty title="No purchase requests yet" body="Raise a purchase request with quotation/bill proof above, or convert an approved staff quotation in Vendors & quotations." /> : (
        <div className="rp-lanes">
          {([["requested", "Requested"], ["approved", "Approved"], ["ordered", "Ordered"], ["received", "Received"], ["rejected", "Rejected"]] as const).map(([k, label]) => {
            const list = prs.filter((r) => r.status === k);
            return (
              <section key={k} className="rp-lane" data-t={k === "received" ? "granted" : k === "rejected" ? "rejected" : k === "approved" ? "sanctioned" : k}><header><b>{label}</b><em>{list.length}</em></header>
                {list.length === 0 ? <p className="rp-none">None</p> : list.map((r) => (
            <article key={r.id} className="cos-card flex flex-col gap-3 p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="cos-mono text-[10.5px] font-semibold text-[var(--m-muted)]">{r.request_no}</span>
                  <h3 className="truncate font-lp-display text-[15.5px] font-semibold text-[var(--m-ink)]">{r.item_name}</h3>
                </div>
                <Pill tone={r.status === "received" ? "ok" : r.status === "rejected" ? "bad" : "info"}>{pretty(r.status)}</Pill>
              </div>
              <p className="text-[12.5px] text-[var(--m-muted)]">
                Qty {r.quantity} · <strong className="text-[var(--m-ink)]">{inr(r.estimated_cost)}</strong>
                {r.vendor ? ` · ${r.vendor}` : ""}
                {r.department ? ` · ${r.department}` : ""}
              </p>
              {r.justification && <p className="text-[12px] text-[var(--m-muted)]">{r.justification}</p>}
              <ProofStrip proofs={prProofs.get(r.id) ?? []} />
              {canEdit && (
                <div className="mt-auto flex flex-col gap-2 border-t border-[var(--m-rule)] pt-3">
                  <ProofUploader entityType="purchase_request" entityId={r.id} defaultKind="invoice" />
                  {r.status !== "received" && r.status !== "rejected" && (
                    <div className="flex flex-wrap gap-2">
                      {r.status === "requested" && <OpsActionBtn label="Approve" onAct={updatePurchaseStatusAction.bind(null, r.id, "approved")} />}
                      <OpsActionBtn label="Mark received" tone="primary" onAct={updatePurchaseStatusAction.bind(null, r.id, "received")} />
                      <OpsActionBtn label="Reject" tone="danger" onAct={updatePurchaseStatusAction.bind(null, r.id, "rejected")} />
                    </div>
                  )}
                </div>
              )}
            </article>
                ))}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
