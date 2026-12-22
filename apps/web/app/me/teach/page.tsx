import { redirect } from "next/navigation";
import { currentPerson } from "@/lib/campus/person";
import { SECTIONS, SectionNav, TeachWorkspace } from "@/components/campus/TeachWorkspace";
import { mentorAnswerAction, mentorProfileAction } from "../actions";
import { assignProjectAction, gradeAction, marksAction, shareMaterialAction } from "./actions";

/** The teacher's own workspace: projects, materials, internal marks and mentoring for the classes they teach. */
export default async function Teach({ searchParams }: { searchParams: Promise<{ section?: string; course?: string }> }) {
  const me = await currentPerson();
  if (me.kind !== "staff" || !me.platformId) redirect("/me");
  const sp = await searchParams;
  const section = SECTIONS.some(([k]) => k === sp.section) ? sp.section! : "classes";
  return (
    <div className="flex flex-col gap-4">
      <h1 className="me-h">Teaching</h1>
      <SectionNav base="/me/teach" active={section} />
      <TeachWorkspace who={{ collegeId: me.collegeId, staffId: me.platformId, authId: me.userId }} section={section} course={sp.course} base="/me/teach"
        actions={{ assign: assignProjectAction, share: shareMaterialAction, grade: gradeAction, marks: marksAction, mentorProfile: mentorProfileAction, mentorAnswer: mentorAnswerAction }} />
    </div>
  );
}
