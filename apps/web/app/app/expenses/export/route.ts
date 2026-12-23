import { NextResponse, type NextRequest } from 'next/server';
import { api } from '../../../../lib/api';
import { getCollege } from '../../../../lib/context';
import { CATEGORY_LABEL, STATUS_LABEL, amountOf, type Row } from '../../../../lib/expenses';

/** A spreadsheet of the expenses in the current filter. Cells starting with = + - @ are defused so a vendor name cannot run as a formula. */
const cell = (v: unknown): string => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replaceAll('"', '""')}"`; };

export async function GET(req: NextRequest) {
  const college = await getCollege(); if (!college) return new NextResponse('Not signed in', { status: 401 });
  const allowed = ['q', 'status', 'category', 'departmentId', 'from', 'to']; const qs = new URLSearchParams();
  for (const k of allowed) { const v = req.nextUrl.searchParams.get(k); if (v) qs.set(k, v); }
  const r = await api<Row[]>(`/v1/expenses/export?${qs}`, { collegeId: college.collegeId });
  if (!r.data) return new NextResponse(r.message ?? 'Could not export', { status: r.status === 403 ? 403 : 502 });
  const head = ['Number', 'Title', 'Category', 'Department', 'Vendor', 'Status', 'Estimated', 'Approved', 'Paid', 'Counts as', 'Paid on', 'Raised by', 'Raised on', 'Quotations', 'Bills'];
  const lines = [head, ...r.data.map((x) => [x.expenseNo, x.title, CATEGORY_LABEL[x.category] ?? x.category, x.department ?? '', x.vendor ?? '', STATUS_LABEL[x.status]?.label ?? x.status, x.estimated, x.approved ?? '', x.paid ?? '', amountOf(x), x.paidOn ?? '', x.requestedBy, x.createdAt.slice(0, 10), x.quotations, x.bills])].map((l) => l.map(cell).join(','));
  return new NextResponse(`﻿${lines.join('\r\n')}`, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="expenses-${new Date().toISOString().slice(0, 10)}.csv"`, 'cache-control': 'private, no-store' } });
}
