import { ModuleFrame } from "@/components/campus/ModuleFrame";
import OrgCurriculumPage from "@/app/org/curriculum/page";

export { metadata } from "@/app/org/curriculum/page";

/** The existing Capabilio syllabus upload, review and publish flow, unchanged, shown inside Academics so the sidebar and navigation stay. */
export default function CampusCurriculumPage() {
  return <ModuleFrame moduleKey="academics" activeKey="curriculum"><div className="cos-embed"><OrgCurriculumPage /></div></ModuleFrame>;
}
