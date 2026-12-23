import { ModuleShell } from '../../../components/ModuleShell';
import { getAccess } from '../../../lib/access';
import { getCollege } from '../../../lib/context';

export default async function Layout({ children }: { children: React.ReactNode }) {
  const college = await getCollege();
  const canManage = college ? (await getAccess(college.collegeId)).has('acad.manage') : false;
  return <ModuleShell moduleId="academics"><div className="ac" data-readonly={canManage ? undefined : 'true'}>{children}</div></ModuleShell>;
}
