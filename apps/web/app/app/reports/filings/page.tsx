import Link from 'next/link';
import { isPage, load } from '../../../../components/ops';
import { STATUS, niceDate } from '../../../../lib/reports';
import { TableSearch } from '../../../../components/TableSearch';

interface Row { id: string; name: string; authority: string; period: string; status: keyof typeof STATUS; dueOn: string | null; submittedOn: string | null; referenceNo: string | null }

export default async function Filings() {
  const r = await load<Row[]>('All filings', '/v1/reports/filings');
  if (isPage(r)) return r.page;
  return (
    <div className="page wide-page rp">
      <div className="page-head"><div><h1>All filings</h1><p className="page-lede">Every report the college has started, newest year first. A filed report keeps the exact figures that were sent.</p></div></div>
      {r.data.length === 0 ? <p className="notice" role="status">Nothing started yet. Open the calendar and start the report that is due next.</p> : (
        <>
        <TableSearch target="filings-table" />
        <div className="table-wrap" id="filings-table"><table className="table"><thead><tr><th>Report</th><th>Year</th><th>Status</th><th>Due</th><th>Filed</th><th>Reference</th><th /></tr></thead>
          <tbody>{r.data.map((x) => (
            <tr key={x.id}><td><b>{x.name}</b><br /><span className="gmeta">{x.authority}</span></td><td>{x.period}</td><td><span className={`rp-chip ${STATUS[x.status].tone}`}>{STATUS[x.status].label}</span></td>
              <td>{x.dueOn ? niceDate(x.dueOn) : '-'}</td><td>{x.submittedOn ? niceDate(x.submittedOn) : '-'}</td><td>{x.referenceNo ?? '-'}</td><td><Link className="btn small ghost" href={`/app/reports/${x.id}`}>Open</Link></td></tr>
          ))}</tbody></table></div>
        </>
      )}
    </div>
  );
}
