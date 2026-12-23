import { notFound } from 'next/navigation';
import { PrintButton } from '../../../../../components/PrintButton';
import { api } from '../../../../../lib/api';
import { getCollege } from '../../../../../lib/context';
import { niceDate } from '../../../../../lib/reports';
import type { Auto, Col, Field } from '../../../../../components/ReportValue';

interface Detail { name: string; authority: string; period: string; status: string; referenceNo: string | null; submittedOn: string | null; template: { sections: { id: string; title: string; fields: Field[] }[] }; auto: Record<string, Auto>; entries: Record<string, unknown> }
const Tbl = ({ cols, rows }: { cols: Col[]; rows: Record<string, unknown>[] }) => rows.length === 0 ? <p>-</p> : <table><thead><tr>{cols.map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{cols.map((c) => <td key={c.key}>{String(r[c.key] ?? '')}</td>)}</tr>)}</tbody></table>;

/** A clean A4 copy to print or save as PDF and send to the university. */
export default async function Print({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const college = await getCollege(); if (!college) notFound();
  const res = await api<Detail>(`/v1/reports/filings/${id}`, { collegeId: college.collegeId }); if (!res.data) notFound();
  const d = res.data;
  return (
    <article className="rp-print">
      <div className="rp-noprint"><PrintButton label="Print or save as PDF" /></div>
      <header><p>{d.authority}</p><h1>{d.name}</h1><p>{college.collegeName} · Academic year {d.period}</p>
        {d.status === 'submitted' ? <p>Filed {d.submittedOn ? niceDate(d.submittedOn) : ''}{d.referenceNo ? ` · Ref ${d.referenceNo}` : ''}</p> : <p><b>Draft. Not yet filed.</b></p>}</header>
      {d.template.sections.map((s) => (
        <section key={s.id}><h2>{s.title}</h2>
          {s.fields.map((f) => { const a = f.auto ? d.auto[f.auto] : undefined; const v = d.entries[f.key];
            return <div key={f.key} className="rp-pf"><h3>{f.label}</h3>
              {f.kind === 'auto' ? (typeof a === 'object' ? <Tbl cols={a.columns} rows={a.rows} /> : <p>{a ?? '-'}</p>)
                : f.kind === 'table' ? <Tbl cols={f.columns!} rows={(v as Record<string, unknown>[]) ?? []} /> : <p>{v ? String(v) : '-'}</p>}</div>; })}
        </section>))}
      <footer><div>Signature of the Principal</div><div>Seal</div></footer>
    </article>
  );
}
