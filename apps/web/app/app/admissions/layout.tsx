import { ModuleShell } from '../../../components/ModuleShell';

export default function Layout({ children }: { children: React.ReactNode }) {
  return <ModuleShell moduleId="admissions">{children}</ModuleShell>;
}
