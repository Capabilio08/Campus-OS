"use client";

import { useActionState, useState, useTransition } from "react";
import { Pencil, Trash2, X } from "lucide-react";
import { FormMessage } from "./Form";
import type { FormState } from "@/lib/campus/auth";
import { deleteAccountAction, updateAccountAction } from "@/app/org/campus/finance/tally-actions";

export interface EditableLedger {
  id: string;
  code: string;
  name: string;
  group_type: string;
  sub_group: string | null;
  opening_balance: number;
  opening_side: string;
  is_system: boolean;
  net: number;
}

/** Interactive Ledger Card with inline Edit (modify code/name/group/sub-group/opening balance) and Delete. */
export function LedgerCard({ account, canEdit }: { account: EditableLedger; canEdit: boolean }) {
  const [editing, setEditing] = useState(false);
  const [delError, setDelError] = useState<string | null>(null);
  const [deleting, startDelete] = useTransition();
  const [state, action, pending] = useActionState<FormState, FormData>(async (prev, fd) => {
    const res = await updateAccountAction(prev, fd);
    if (res.ok) setEditing(false);
    return res;
  }, {});

  const inr = (v: number) => `₹${v.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

  return (
    <article className="cos-card flex flex-col gap-2.5 p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="cos-mono rounded bg-[var(--m-ground)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--t-fg)]">
          {account.code}
        </span>
        <div className="flex items-center gap-1">
          {account.is_system && <span className="mr-1 text-[10px] text-[var(--m-off)]">System</span>}
          {canEdit && (
            <>
              <button
                type="button"
                aria-label={`Edit ${account.name}`}
                onClick={() => {
                  setEditing((v) => !v);
                  setDelError(null);
                }}
                className="rounded-md p-1 text-[var(--m-muted)] hover:bg-[var(--m-ground)] hover:text-[var(--m-ink)]"
              >
                {editing ? <X size={13} /> : <Pencil size={13} />}
              </button>
              <button
                type="button"
                disabled={deleting}
                aria-label={`Delete ${account.name}`}
                onClick={() => {
                  setDelError(null);
                  startDelete(async () => {
                    const r = await deleteAccountAction(account.id);
                    if (r.error) setDelError(r.error);
                  });
                }}
                className="rounded-md p-1 text-[var(--m-muted)] hover:bg-[#fdeeee] hover:text-[#b42318] disabled:opacity-50"
              >
                <Trash2 size={13} />
              </button>
            </>
          )}
        </div>
      </div>

      {!editing ? (
        <>
          <h3 className="font-lp-display text-[14.5px] font-semibold text-[var(--m-ink)]">{account.name}</h3>
          {account.sub_group && <p className="text-[11.5px] text-[var(--m-muted)]">{account.sub_group}</p>}
          <p className="cos-num mt-auto pt-2 text-[19px] leading-none text-[var(--m-ink)]">
            {inr(Math.abs(account.net))}{" "}
            <span className={`cos-mono text-[11px] font-semibold ${account.net >= 0 ? "text-[#0c1020]" : "text-[#a14b07]"}`}>
              {account.net >= 0 ? "Dr" : "Cr"}
            </span>
          </p>
          {account.opening_balance > 0 && (
            <p className="cos-mono text-[10px] text-[var(--m-off)]">
              Opening: {inr(account.opening_balance)} {account.opening_side === "debit" ? "Dr" : "Cr"}
            </p>
          )}
        </>
      ) : (
        <form action={action} className="flex flex-col gap-2 border-t border-[var(--m-rule)] pt-2">
          <input type="hidden" name="id" value={account.id} />
          <div className="grid grid-cols-2 gap-2">
            <input name="code" defaultValue={account.code} required className="o-input !py-1.5 !text-[12px] uppercase" placeholder="Code" />
            <select name="groupType" defaultValue={account.group_type} className="o-input !py-1.5 !text-[12px]">
              <option value="asset">Asset</option>
              <option value="liability">Liability</option>
              <option value="equity">Capital / Equity</option>
              <option value="income">Income</option>
              <option value="expense">Expense</option>
            </select>
          </div>
          <input name="name" defaultValue={account.name} required className="o-input !py-1.5 !text-[12px]" placeholder="Ledger name" />
          <input name="subGroup" defaultValue={account.sub_group ?? ""} className="o-input !py-1.5 !text-[12px]" placeholder="Sub-group" />
          <div className="grid grid-cols-2 gap-2">
            <input name="openingBalance" type="number" min={0} step="0.01" defaultValue={account.opening_balance} className="o-input !py-1.5 !text-[12px]" placeholder="Opening ₹" />
            <select name="openingSide" defaultValue={account.opening_side} className="o-input !py-1.5 !text-[12px]">
              <option value="debit">Dr</option>
              <option value="credit">Cr</option>
            </select>
          </div>
          <FormMessage state={state} />
          <div className="flex items-center gap-2">
            <button type="submit" disabled={pending} className="rounded-lg bg-[var(--m-ink)] px-3 py-1 text-[11.5px] font-semibold text-[#fff] disabled:opacity-50">
              {pending ? "Saving…" : "Save"}
            </button>
            <button type="button" onClick={() => setEditing(false)} className="text-[11px] text-[var(--m-muted)]">Cancel</button>
          </div>
        </form>
      )}
      {delError && <p className="text-[11px] font-medium text-[#b42318]">{delError}</p>}
    </article>
  );
}
