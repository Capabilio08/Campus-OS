import { redirect } from 'next/navigation';
import { ExpenseFields } from '../../../../components/ExpenseFields';
import { Flash } from '../../../../components/ops';
import { api } from '../../../../lib/api';
import { getCollege } from '../../../../lib/context';
import { expenseBody } from '../../../../lib/expenses';

async function create(f: FormData): Promise<void> {
  'use server';
  const r = await api<{ id: string }>('/v1/expenses', { method: 'POST', collegeId: String(f.get('college')), body: expenseBody(f) });
  redirect(r.ok && r.data ? `/app/expenses/${r.data.id}?ok=${encodeURIComponent('Saved as a draft. Attach the quotation or bill, then send it for approval.')}` : `/app/expenses/new?error=${encodeURIComponent(r.message ?? 'Could not save the expense')}`);
}

export default async function NewExpense({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const f = await searchParams; const college = await getCollege();
  if (!college) return <div className="page"><h1>Raise an expense</h1><p className="notice" role="alert">No college is linked to your account.</p></div>;
  const [depts, vendors] = await Promise.all([api<{ id: string; name: string }[]>('/v1/expenses/departments', { collegeId: college.collegeId }), api<{ id: string; name: string }[]>('/v1/finance/vendors/options', { collegeId: college.collegeId })]);
  return (
    <div className="page ex">
      <div className="page-head"><div><h1>Raise an expense</h1><p className="page-lede">Describe what you need. In the next step you attach the quotation or bill, then send it to Finance for approval.</p></div></div>
      <Flash error={f.error} />
      <form action={create} className="ex-form"><input type="hidden" name="college" value={college.collegeId} />
        <ExpenseFields departments={depts.data ?? []} vendors={vendors.data ?? []} />
        <div className="ex-actions"><button className="btn" type="submit">Save and attach files</button></div></form>
    </div>
  );
}
