import { ModuleFrame } from "@/components/campus/ModuleFrame";
import OrgCalendarPage from "@/app/org/calendar/page";

export { metadata } from "@/app/org/calendar/page";

/** The existing semester-dates page, unchanged, shown inside Academics. */
export default function CampusCalendarPage() {
  return <ModuleFrame moduleKey="academics" activeKey="calendar"><div className="cos-embed"><OrgCalendarPage /></div></ModuleFrame>;
}
