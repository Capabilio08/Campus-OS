import { ModuleShell } from '../../../../components/ModuleShell';

export default async function Layout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ModuleShell moduleId={id}>{children}</ModuleShell>;
}
