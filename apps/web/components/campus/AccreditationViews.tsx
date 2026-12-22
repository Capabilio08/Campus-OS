import { ChecksScreen, OverviewScreen, PreviewScreen, ProfileScreen, WorkspaceScreen, type AccredParams } from "./AccreditationScreens";

/** Accreditation and reporting: readiness, a workspace per report, a printable preview, the college profile, and live health checks. */
export async function AccreditationView({ collegeId, view, sp }: { collegeId: string; view: string; sp: AccredParams }) {
  if (view === "workspace") return <WorkspaceScreen collegeId={collegeId} sp={sp} />;
  if (view === "preview") return <PreviewScreen collegeId={collegeId} sp={sp} />;
  if (view === "profile") return <ProfileScreen collegeId={collegeId} />;
  if (view === "checks") return <ChecksScreen collegeId={collegeId} />;
  return <OverviewScreen collegeId={collegeId} />;
}
