import Link from 'next/link';

/** Previous / next links that keep every other filter in the address. */
export function Pager({ basePath, params, page, total, pageSize, noun }: { basePath: string; params: Record<string, string | undefined>; page: number; total: number; pageSize: number; noun: string }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const href = (p: number) => {
    const q = new URLSearchParams(Object.entries(params).filter(([k, v]) => v && k !== 'page') as [string, string][]);
    if (p > 1) q.set('page', String(p));
    const s = q.toString();
    return s ? `${basePath}?${s}` : basePath;
  };
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1; const to = Math.min(total, page * pageSize);
  return (
    <nav className="pager" aria-label="Pages">
      <span>{from}-{to} of {total.toLocaleString('en-IN')} {noun}</span>
      <span className="pager-links">
        {page > 1 ? <Link href={href(page - 1)} rel="prev">Previous</Link> : <span className="pager-off">Previous</span>}
        <span>Page {page} of {pages}</span>
        {page < pages ? <Link href={href(page + 1)} rel="next">Next</Link> : <span className="pager-off">Next</span>}
      </span>
    </nav>
  );
}
