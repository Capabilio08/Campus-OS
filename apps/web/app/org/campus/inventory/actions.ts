"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAuthedUser } from "@/lib/supabase/auth";
import { createServiceClient } from "@/lib/supabase/service";
import { notify } from "@/lib/notifications/notify";
import { untyped } from "@/lib/org/db";
import { kindOf } from "@/lib/org/roles";
import { campusAdmin, fail, FormError, type FormState } from "@/lib/campus/auth";
import { campusQueryParams, campusTx } from "@/lib/campus/db";
import { storeUpload } from "@/lib/campus/files";

const raw = (f: FormData) =>
  Object.fromEntries([...f.entries()].map(([k, v]) => [k, typeof v === "string" ? v : ""]));
const opt = (v?: string) => (v && v.trim() ? v.trim() : null);
const uuidOpt = z.string().uuid().or(z.literal("")).optional();
const dateOpt = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal("")).optional();
const reqNo = (prefix: string) =>
  `${prefix}-${new Date().getFullYear().toString().slice(-2)}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

function refreshInventory() {
  revalidatePath("/org/campus/inventory", "layout");
  revalidatePath("/org/campus/finance");
  revalidatePath("/org/campus");
}

function hasFile(f: FormData, key: string): File | null {
  const v = f.get(key);
  return v instanceof File && v.size > 0 ? v : null;
}

async function saveProofRow(
  collegeId: string,
  entityType: "quotation" | "purchase_request" | "store_item" | "asset" | "maintenance" | "vendor",
  entityId: string,
  proofKind: "photo" | "quotation" | "invoice" | "warranty" | "receipt" | "before_photo" | "after_photo" | "other",
  file: File,
  uploadedBy: string
) {
  const stored = await storeUpload(file, collegeId, `inventory/${entityType}/${entityId}`);
  await campusQueryParams(
    `insert into campus_ops.inventory_proofs
       (college_id, entity_type, entity_id, proof_kind, file_name, mime_type, size_bytes, sha256, storage_key, uploaded_by_name)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [collegeId, entityType, entityId, proofKind, stored.name, stored.mime, stored.size, stored.sha256, stored.key, uploadedBy]
  );
}

// ------------------------------------------------------------------ Universal Proof Uploader
export async function uploadInventoryProofAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const { user } = await requireAuthedUser();
    const i = z.object({
      entityType: z.enum(["quotation", "purchase_request", "store_item", "asset", "maintenance", "vendor"]),
      entityId: z.string().uuid(),
      proofKind: z.enum(["photo", "quotation", "invoice", "warranty", "receipt", "before_photo", "after_photo", "other"]).default("photo"),
    }).parse(raw(f));

    const file = hasFile(f, "file");
    if (!file) return { error: "Choose an image (JPEG/PNG) or PDF file to upload." };

    const uploader = user.email || "Admin";
    await saveProofRow(collegeId, i.entityType, i.entityId, i.proofKind, file, uploader);
    refreshInventory();
    return { ok: "Proof uploaded and linked permanently." };
  } catch (e) {
    return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e);
  }
}

// ------------------------------------------------------------------ Vendors (moved from Finance -> Inventory & Assets)
export async function createVendorAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const { user } = await requireAuthedUser();
    const i = z.object({
      name: z.string().trim().min(2, "Enter vendor name").max(140),
      contactPerson: z.string().trim().max(120).optional(),
      phone: z.string().trim().max(30).optional(),
      email: z.string().trim().email("Enter a valid email").or(z.literal("")).optional(),
      gstin: z.string().trim().max(24).optional(),
      address: z.string().trim().max(300).optional(),
      notes: z.string().trim().max(400).optional(),
    }).parse(raw(f));

    const [created] = await campusQueryParams<{ id: string }>(
      `insert into fin.vendors (college_id, name, contact_person, phone, email, gstin, address, notes, active)
       values ($1,$2,$3,$4,$5,$6,$7,$8,true)
       returning id`,
      [collegeId, i.name, opt(i.contactPerson), opt(i.phone), opt(i.email), opt(i.gstin)?.toUpperCase() ?? null, opt(i.address), opt(i.notes)]
    );

    const file = hasFile(f, "proofFile");
    if (file && created) {
      await saveProofRow(collegeId, "vendor", created.id, "other", file, user.email || "Admin");
    }

    refreshInventory();
    return { ok: `Vendor ${i.name} added to Inventory & Assets.` };
  } catch (e) {
    return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e);
  }
}

export async function toggleVendorActiveAction(vendorId: string, nextActive: boolean): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    await campusQueryParams(
      "update fin.vendors set active=$3 where id=$1 and college_id=$2",
      [z.string().uuid().parse(vendorId), collegeId, nextActive]
    );
    refreshInventory();
    return { ok: nextActive ? "Vendor marked active." : "Vendor paused." };
  } catch (e) {
    return fail(e);
  }
}

// ------------------------------------------------------------------ Staff Vendor Quotations -> Management Decision
export async function submitQuotationAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId, institutionId } = await campusAdmin();
    const { user } = await requireAuthedUser();
    const i = z.object({
      vendorId: uuidOpt,
      vendorName: z.string().trim().max(140).optional(),
      itemName: z.string().trim().min(2, "Enter equipment/item name").max(160),
      category: z.string().trim().min(2).max(60).default("equipment"),
      departmentId: uuidOpt,
      quantity: z.coerce.number().int().min(1).max(10000).default(1),
      unitPrice: z.coerce.number().min(0).default(0),
      submittedByName: z.string().trim().min(2, "Enter staff member name").max(120),
      notes: z.string().trim().max(500).optional(),
    }).parse(raw(f));

    const vendorId = opt(i.vendorId);
    let vendorName = opt(i.vendorName);
    if (vendorId && !vendorName) {
      const [v] = await campusQueryParams<{ name: string }>(
        "select name from fin.vendors where id=$1 and college_id=$2 limit 1",
        [vendorId, collegeId]
      );
      vendorName = v?.name ?? null;
    }
    if (!vendorName) return { error: "Select a vendor or enter the vendor name." };

    const total = Number((i.quantity * i.unitPrice).toFixed(2));
    const quoteNo = reqNo("QT");
    const [created] = await campusQueryParams<{ id: string }>(
      `insert into campus_ops.vendor_quotations
         (college_id, quote_no, vendor_id, vendor_name, item_name, category, department_id, quantity, unit_price, total_amount, submitted_by_name, notes, status)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'pending')
       returning id`,
      [collegeId, quoteNo, vendorId, vendorName, i.itemName, i.category, opt(i.departmentId), i.quantity, i.unitPrice, total, i.submittedByName, opt(i.notes)]
    );

    const file = hasFile(f, "proofFile");
    if (file && created) {
      await saveProofRow(collegeId, "quotation", created.id, "quotation", file, i.submittedByName);
    }

    // Notify management (Principal / VP / Leadership) to review the uploaded quotation.
    try {
      const service = createServiceClient();
      const { data } = await untyped(service)
        .from("institution_memberships")
        .select("user_id, role")
        .eq("institution_id", institutionId)
        .eq("status", "active")
        .neq("role", "student")
        .limit(500);
      const mgmt = ((data ?? []) as { user_id: string; role: string }[])
        .filter((m) => kindOf(m.role) === "admin" || kindOf(m.role) === "leader")
        .map((m) => m.user_id);
      if (mgmt.length > 0) {
        await notify(service, {
          userIds: mgmt,
          type: "vendor_quotation",
          title: `Quotation awaiting review: ${i.itemName} (₹${total.toLocaleString("en-IN")})`,
          body: `Submitted by ${i.submittedByName} from ${vendorName}${file ? " with proof attached" : " (no file attached)"}.`,
          href: "/org/campus/inventory?v=vendors",
          actorId: user.id,
          institutionId,
          dedupeKey: `quote:${created.id}`,
        });
      }
    } catch {
      // Non-fatal
    }

    refreshInventory();
    return { ok: `Quotation ${quoteNo} uploaded for management review${file ? " with proof attached" : ""}.` };
  } catch (e) {
    return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e);
  }
}

export async function decideQuotationAction(
  quotationId: string,
  decision: "approved" | "rejected",
  remark?: string
): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const { user } = await requireAuthedUser();
    const decider = user.email || "Management";
    await campusQueryParams(
      `update campus_ops.vendor_quotations
          set status=$3, management_note=$4, decided_by_name=$5, decided_at=now()
        where id=$1 and college_id=$2`,
      [z.string().uuid().parse(quotationId), collegeId, decision, opt(remark), decider]
    );
    refreshInventory();
    return { ok: decision === "approved" ? "Quotation approved to proceed." : "Quotation rejected." };
  } catch (e) {
    return fail(e);
  }
}

export async function convertQuotationToPrAction(quotationId: string): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const prNo = reqNo("PR");
    await campusTx(async (tx) => {
      const q = (
        await tx.query<{
          id: string;
          vendor_id: string | null;
          item_name: string;
          department_id: string | null;
          quantity: number;
          total_amount: string;
          notes: string | null;
          status: string;
        }>("select * from campus_ops.vendor_quotations where id=$1 and college_id=$2 limit 1", [
          z.string().uuid().parse(quotationId),
          collegeId,
        ])
      ).rows[0];
      if (!q) throw new FormError("Quotation not found.");
      if (q.status === "converted") throw new FormError("Already converted to a purchase request.");

      const pr = (
        await tx.query<{ id: string }>(
          `insert into campus_ops.purchase_requests (college_id, request_no, item_name, department_id, vendor_id, quantity, estimated_cost, status, justification)
           values ($1,$2,$3,$4,$5,$6,$7,'approved',$8) returning id`,
          [collegeId, prNo, q.item_name, q.department_id, q.vendor_id, q.quantity, Number(q.total_amount), q.notes ?? "Converted from approved vendor quotation"]
        )
      ).rows[0];

      await tx.query(
        "update campus_ops.vendor_quotations set status='converted', purchase_request_id=$3 where id=$1 and college_id=$2",
        [q.id, collegeId, pr.id]
      );

      // Copy quotation proof reference to the new Purchase Request so proof chain stays intact!
      await tx.query(
        `insert into campus_ops.inventory_proofs
           (college_id, entity_type, entity_id, proof_kind, file_name, mime_type, size_bytes, sha256, storage_key, uploaded_by_name)
         select college_id, 'purchase_request', $3, proof_kind, file_name, mime_type, size_bytes, sha256, storage_key, uploaded_by_name
           from campus_ops.inventory_proofs
          where college_id=$1 and entity_type='quotation' and entity_id=$2`,
        [collegeId, q.id, pr.id]
      );
    });
    refreshInventory();
    return { ok: `Converted to Purchase Request ${prNo} with attached proof.` };
  } catch (e) {
    return fail(e);
  }
}

// ------------------------------------------------------------------ Purchase Request with Proof
export async function createPrWithProofAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const { user } = await requireAuthedUser();
    const i = z.object({
      itemName: z.string().trim().min(2).max(160),
      departmentId: uuidOpt,
      vendorId: uuidOpt,
      quantity: z.coerce.number().int().min(1).max(10000).default(1),
      estimatedCost: z.coerce.number().min(0).default(0),
      justification: z.string().trim().max(400).optional(),
    }).parse(raw(f));

    const [created] = await campusQueryParams<{ id: string }>(
      `insert into campus_ops.purchase_requests (college_id, request_no, item_name, department_id, vendor_id, quantity, estimated_cost, status, justification)
       values ($1,$2,$3,$4,$5,$6,$7,'requested',$8) returning id`,
      [collegeId, reqNo("PR"), i.itemName, opt(i.departmentId), opt(i.vendorId), i.quantity, i.estimatedCost, opt(i.justification)]
    );

    const file = hasFile(f, "proofFile");
    if (file && created) {
      await saveProofRow(collegeId, "purchase_request", created.id, "quotation", file, user.email || "Admin");
    }
    refreshInventory();
    return { ok: file ? "Purchase request submitted with proof attached." : "Purchase request submitted." };
  } catch (e) {
    return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e);
  }
}

// ------------------------------------------------------------------ Store Item with Photo Proof + Quick Stock Adjustment
export async function createStoreItemWithProofAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const { user } = await requireAuthedUser();
    const i = z.object({
      sku: z.string().trim().min(2).max(40),
      name: z.string().trim().min(2).max(140),
      category: z.string().trim().min(2).max(60),
      unit: z.string().trim().max(24).default("pcs"),
      qtyInStock: z.coerce.number().int().min(0).default(0),
      reorderLevel: z.coerce.number().int().min(0).default(5),
      location: z.string().trim().max(80).optional(),
    }).parse(raw(f));

    const [created] = await campusQueryParams<{ id: string }>(
      `insert into campus_ops.store_items (college_id, sku, name, category, unit, qty_in_stock, reorder_level, location, last_verified_on)
       values ($1,$2,$3,$4,$5,$6,$7,$8,current_date) returning id`,
      [collegeId, i.sku.toUpperCase(), i.name, i.category, i.unit, i.qtyInStock, i.reorderLevel, opt(i.location)]
    );

    const file = hasFile(f, "proofFile");
    if (file && created) {
      await saveProofRow(collegeId, "store_item", created.id, "photo", file, user.email || "Admin");
    }
    refreshInventory();
    return { ok: file ? "Store item saved with photo proof." : "Store item added." };
  } catch (e) {
    return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e);
  }
}

export async function adjustStoreQtyAction(itemId: string, delta: number): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    await campusQueryParams(
      `update campus_ops.store_items
          set qty_in_stock = greatest(0, qty_in_stock + $3), last_verified_on = current_date, updated_at = now()
        where id=$1 and college_id=$2`,
      [z.string().uuid().parse(itemId), collegeId, Math.trunc(delta)]
    );
    refreshInventory();
    return { ok: "Stock updated." };
  } catch (e) {
    return fail(e);
  }
}

// ------------------------------------------------------------------ Assets with Serial No, Warranty, Photo & Invoice Proof
export async function createAssetWithProofAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const { user } = await requireAuthedUser();
    const i = z.object({
      assetTag: z.string().trim().min(2).max(50),
      name: z.string().trim().min(2).max(160),
      category: z.string().trim().min(2).max(60),
      serialNo: z.string().trim().max(80).optional(),
      departmentId: uuidOpt,
      vendorId: uuidOpt,
      location: z.string().trim().max(100).optional(),
      purchaseCost: z.coerce.number().min(0).default(0),
      purchasedOn: dateOpt,
      warrantyUntil: dateOpt,
    }).parse(raw(f));

    const [created] = await campusQueryParams<{ id: string }>(
      `insert into campus_ops.assets
         (college_id, asset_tag, name, category, serial_no, department_id, vendor_id, location, purchase_cost, purchased_on, warranty_until, status, condition)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'in_use','good')
       returning id`,
      [
        collegeId,
        i.assetTag.toUpperCase(),
        i.name,
        i.category,
        opt(i.serialNo),
        opt(i.departmentId),
        opt(i.vendorId),
        opt(i.location),
        i.purchaseCost,
        opt(i.purchasedOn),
        opt(i.warrantyUntil),
      ]
    );

    const uploader = user.email || "Admin";
    const photo = hasFile(f, "photoFile");
    const invoice = hasFile(f, "invoiceFile");
    if (photo && created) await saveProofRow(collegeId, "asset", created.id, "photo", photo, uploader);
    if (invoice && created) await saveProofRow(collegeId, "asset", created.id, "invoice", invoice, uploader);

    refreshInventory();
    return {
      ok: `Asset ${i.assetTag.toUpperCase()} tagged${photo || invoice ? " with proof attached." : " (upload photo/invoice proof anytime)."}`,
    };
  } catch (e) {
    return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e);
  }
}

// ------------------------------------------------------------------ Maintenance with Before/After/Bill Proof
export async function createMaintenanceWithProofAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const { user } = await requireAuthedUser();
    const i = z.object({
      assetId: z.string().uuid("Select an asset"),
      issue: z.string().trim().min(3).max(300),
      vendorName: z.string().trim().max(120).optional(),
      cost: z.coerce.number().min(0).default(0),
      proofKind: z.enum(["before_photo", "after_photo", "receipt", "invoice", "photo"]).default("before_photo"),
    }).parse(raw(f));

    const [created] = await campusQueryParams<{ id: string }>(
      `insert into campus_ops.asset_maintenance (college_id, asset_id, issue, vendor_name, cost, status)
       values ($1,$2,$3,$4,$5,'open') returning id`,
      [collegeId, i.assetId, i.issue, opt(i.vendorName), i.cost]
    );
    await campusQueryParams("update campus_ops.assets set status='maintenance' where id=$1 and college_id=$2", [i.assetId, collegeId]);

    const file = hasFile(f, "proofFile");
    if (file && created) {
      await saveProofRow(collegeId, "maintenance", created.id, i.proofKind, file, user.email || "Admin");
    }

    refreshInventory();
    return { ok: file ? "Maintenance ticket logged with proof attached." : "Maintenance ticket logged." };
  } catch (e) {
    return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e);
  }
}
