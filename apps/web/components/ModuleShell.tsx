import { notFound } from 'next/navigation';
import { getAccess } from '../lib/access';
import { getCollege } from '../lib/context';
import { MODULES, pagesOf } from '../lib/modules';
import { ModuleSidebar } from './ModuleSidebar';

export async function ModuleShell({ moduleId, children }: { moduleId: string; children: React.ReactNode }) {
  const mod = MODULES.find((m) => m.id === moduleId);
  if (!mod) notFound();
  const college = await getCollege();
  const perms = college ? await getAccess(college.collegeId) : new Set<string>();
  // only pages that exist: nothing is listed as "coming soon"
  const pages = pagesOf(mod.id).filter((p) => p.href && (!p.needs || perms.has(p.needs)));
  return (
    <div className="module">
      <ModuleSidebar id={mod.id} area={mod.area} name={mod.name} pages={pages} />
      <div className="module-main">{children}</div>
    </div>
  );
}
