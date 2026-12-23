import { notFound } from 'next/navigation';
import { MODULES, STATUS_LABEL, pagesOf } from '../../../../lib/modules';


export default async function ModulePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const mod = MODULES.find((m) => m.id === id);
  if (!mod) notFound();
  const planned = pagesOf(id);
  return (
    <div className="page">
      <h1>{mod.name}</h1>
      <p className="page-lede">{mod.summary}</p>
      <p className="notice notice-planned" role="status"><strong>{STATUS_LABEL[mod.status]}.</strong> This module has not been built yet. Its dashboard will appear here once it is.</p>
      <h2 className="page-h2">What it will cover</h2>
      <ul className="bullets">{mod.scope.map((s) => <li key={s}>{s}</li>)}</ul>
      {planned.length > 0 && (<><h2 className="page-h2">Planned pages</h2><ul className="bullets">{planned.map((p) => <li key={p.label}>{p.label}</li>)}</ul></>)}
    </div>
  );
}
