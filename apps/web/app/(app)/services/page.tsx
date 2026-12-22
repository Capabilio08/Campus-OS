import type { Metadata } from "next";
import { requireAuthedUser } from "@/lib/supabase/auth";
import { campusCollegeId, campusQueryParams } from "@/lib/campus/db";
import {
  StudentCertificateForm,
  StudentGatePassesPanel,
  StudentHostelComplaintForm,
  StudentServicesTabs,
  StudentSurveyCard,
  StudentTransportCard,
  type StudentGatePassItem,
  type StudentHostelComplaintItem,
  type StudentHostelInfo,
  type StudentTransportInfo,
} from "@/components/student/StudentServicesClient";
import { CampusLifePanel } from "@/components/student/CampusLifePanel";
import { ConcernCard } from "@/components/campus/ConcernCard";

export const metadata: Metadata = { title: "Student Services — Capabilio AI" };

function inferFloor(roomNo: string | null): number | null {
  if (!roomNo) return null;
  const digits = roomNo.replace(/[^0-9]/g, "");
  if (digits.length >= 3) return Number(digits[0]);
  if (digits.length > 0) return 0;
  return null;
}

const pretty = (s: string) => s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const statusTone = (s: string) =>
  s === "issued"
    ? "bg-app-success-container text-app-success"
    : s === "ready"
      ? "bg-app-blue-container text-app-blue"
      : s === "rejected"
        ? "bg-[#fdeeee] text-[#b42318]"
        : "bg-app-warning-container text-app-warning";

export default async function StudentServicesPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const sp = await searchParams;
  const { supabase, user } = await requireAuthedUser();
  const { data: mem } = await supabase
    .from("institution_memberships")
    .select("institution_id")
    .eq("user_id", user.id)
    .eq("role", "student")
    .eq("status", "active")
    .limit(1)
    .maybeSingle();

  const collegeId = mem ? await campusCollegeId(mem.institution_id) : null;
  const [stu] = collegeId && user.email
    ? await campusQueryParams<{ id: string }>(
        "select id from sis.students where college_id=$1 and lower(email)=lower($2) limit 1",
        [collegeId, user.email]
      )
    : [];

  if (!collegeId || !stu) {
    return (
      <div className="mx-auto max-w-4xl py-8">
        <h1 className="font-lp-display text-[28px] font-bold tracking-tight text-[var(--m-ink)]">Student Services</h1>
        <p className="mt-2 text-[14px] text-app-muted">
          Your account is not linked to an active college student record yet. Once linked, you can request certificates and rate college surveys here.
        </p>
      </div>
    );
  }

  const [certs, surveys, myVotes, stayRows, gatePassRows] = await Promise.all([
    campusQueryParams<{
      id: string;
      cert_type: string;
      purpose: string | null;
      status: string;
      requested_on: Date;
      issued_on: Date | null;
    }>(
      "select id, cert_type, purpose, status, requested_on, issued_on from campus_ops.certificate_requests where college_id=$1 and student_id=$2 order by created_at desc",
      [collegeId, stu.id]
    ),
    campusQueryParams<{ id: string; title: string; closes_on: Date | null }>(
      "select id, title, closes_on from campus_ops.surveys where college_id=$1 and audience='students' and status='open' order by created_at desc",
      [collegeId]
    ),
    campusQueryParams<{ survey_id: string; rating: number; comment: string | null }>(
      "select survey_id, rating, comment from campus_ops.survey_responses where college_id=$1 and student_id=$2",
      [collegeId, stu.id]
    ),
    campusQueryParams<{
      residence: string;
      hostel_block: string | null;
      room_no: string | null;
      block_kind: string | null;
      allocated_floor: number | null;
      transport: string | null;
      bus_route: string | null;
      bus_stop: string | null;
    }>(
      `select v.residence, v.hostel_block, v.room_no, b.kind block_kind,
              (select hr.allocated_floor from campus_ops.hostel_requests hr where hr.student_id=v.student_id and hr.status='approved' order by hr.updated_at desc limit 1) allocated_floor,
              v.transport, v.bus_route, v.bus_stop
         from campus.student_services v
         left join hostel.blocks b on b.college_id=$1 and b.name=v.hostel_block
        where v.college_id=$1 and v.student_id=$2
        limit 1`,
      [collegeId, stu.id]
    ),
    campusQueryParams<{
      id: string;
      pass_code: string | null;
      reason: string;
      exit_period: string | null;
      attendance_note: string | null;
      status: string;
      issued_at: Date;
      exited_at: Date | null;
      returned_at: Date | null;
      valid_until: Date | null;
    }>(
      `select id, pass_code, reason, exit_period, attendance_note, status, issued_at, exited_at, returned_at, valid_until
         from campus_ops.gate_passes
        where college_id=$1 and student_id=$2
        order by (status in ('issued','exited')) desc, issued_at desc
        limit 30`,
      [collegeId, stu.id]
    ),
  ]);

  const toIso = (v: Date | null) => (v ? (v instanceof Date ? v.toISOString() : String(v)) : null);
  const studentGatePasses: StudentGatePassItem[] = gatePassRows.map((g) => ({
    id: g.id,
    passCode: g.pass_code ?? `GP-${g.id.slice(0, 8).toUpperCase()}`,
    reason: g.reason,
    exitPeriod: g.exit_period,
    attendanceNote: g.attendance_note,
    status: g.status,
    issuedAt: toIso(g.issued_at) ?? new Date().toISOString(),
    exitedAt: toIso(g.exited_at),
    returnedAt: toIso(g.returned_at),
    validUntil: toIso(g.valid_until),
  }));
  const activeGatePassCount = studentGatePasses.filter((g) => g.status === "issued" || g.status === "exited").length;

  const stay = stayRows[0];
  const isHostelResident = stay?.residence === "hostel";
  const hasBusPass = stay?.transport === "college_bus" && Boolean(stay.bus_route);
  let hostelInfo: StudentHostelInfo | null = null;
  let hostelComplaints: StudentHostelComplaintItem[] = [];
  let transportInfo: StudentTransportInfo | null = null;

  if (hasBusPass && stay?.bus_route) {
    const [rt] = await campusQueryParams<{
      id: string;
      name: string;
      vehicle_no: string | null;
      make_model: string | null;
      driver_name: string | null;
      driver_phone: string | null;
    }>(
      `select id, name, vehicle_no, make_model, driver_name, driver_phone
         from transport.routes
        where college_id=$1 and name=$2
        limit 1`,
      [collegeId, stay.bus_route]
    );
    const routeStops = rt
      ? await campusQueryParams<{ seq: number; name: string; pickup_time: string | null }>(
          `select seq, name, to_char(pickup_time,'HH24:MI') pickup_time
             from transport.stops
            where college_id=$1 and route_id=$2
            order by seq`,
          [collegeId, rt.id]
        )
      : [];
    const myStop = routeStops.find(
      (s) => stay.bus_stop && s.name.toLowerCase() === stay.bus_stop.toLowerCase()
    );
    transportInfo = {
      routeName: rt?.name ?? stay.bus_route,
      vehicleNo: rt?.vehicle_no ?? null,
      makeModel: rt?.make_model ?? null,
      driverName: rt?.driver_name ?? null,
      driverPhone: rt?.driver_phone ?? null,
      stopName: stay.bus_stop ?? null,
      pickupTime: myStop?.pickup_time ?? null,
      stops: routeStops.map((s) => ({ seq: s.seq, name: s.name, pickupTime: s.pickup_time })),
    };
  }

  if (isHostelResident && stay) {
    const [rawComplaints, timingsRows] = await Promise.all([
      campusQueryParams<{
        id: string;
        category: string;
        body: string;
        status: string;
        resolution_note: string | null;
        created_at: Date;
        resolved_at: Date | null;
      }>(
        `select id, category, body, status, resolution_note, created_at, resolved_at
           from hostel.complaints
          where college_id=$1 and student_id=$2
          order by (status<>'resolved') desc, created_at desc`,
        [collegeId, stu.id]
      ),
      campusQueryParams<{ warden_name: string | null; warden_phone: string | null }>(
        "select warden_name, warden_phone from campus_ops.hostel_timings where college_id=$1 limit 1",
        [collegeId]
      ),
    ]);

    hostelInfo = {
      block: stay.hostel_block ?? "—",
      blockKind: stay.block_kind,
      floor: stay.allocated_floor ?? inferFloor(stay.room_no),
      roomNo: stay.room_no ?? "—",
      wardenName: timingsRows[0]?.warden_name ?? null,
      wardenPhone: timingsRows[0]?.warden_phone ?? null,
    };

    hostelComplaints = rawComplaints.map((c) => ({
      id: c.id,
      category: c.category,
      body: c.body,
      status: c.status,
      resolutionNote: c.resolution_note,
      createdAt: c.created_at instanceof Date ? c.created_at.toISOString() : String(c.created_at),
      resolvedAt: c.resolved_at ? (c.resolved_at instanceof Date ? c.resolved_at.toISOString() : String(c.resolved_at)) : null,
    }));
  }

  const [clubRows, eventRows, scholarRows] = await Promise.all([
    campusQueryParams<{ id: string; name: string; category: string; description: string | null; members: number; joined: boolean }>("select c.id, c.name, c.category, c.description, c.members_count members, exists (select 1 from campus_ops.club_members m where m.club_id=c.id and m.student_id=$2) joined from campus_ops.clubs c where c.college_id=$1 order by c.name", [collegeId, stu.id]),
    campusQueryParams<{ id: string; title: string; on: string; venue: string | null; going: number; mine: boolean; club: string | null }>("select e.id, e.title, to_char(e.event_on,'DD Mon YYYY') \"on\", e.venue, e.participants_count going, exists (select 1 from campus_ops.event_rsvps r where r.event_id=e.id and r.student_id=$2) mine, c.name club from campus_ops.campus_events e left join campus_ops.clubs c on c.id=e.club_id where e.college_id=$1 and e.event_on >= current_date order by e.event_on limit 12", [collegeId, stu.id]),
    campusQueryParams<{ id: string; scheme: string; provider: string | null; amount: number; status: string }>("select id, scheme_name scheme, provider, amount::float8 amount, status from campus_ops.scholarships where college_id=$1 and student_id=$2 order by created_at desc", [collegeId, stu.id]),
  ]);
  const clubs = clubRows, events = eventRows, scholarships = scholarRows;
  const voteMap = new Map(myVotes.map((v) => [v.survey_id, v]));
  const openHostelCount = hostelComplaints.filter((c) => c.status !== "resolved").length;

  const certificatesPanel = (
    <section className="flex flex-col gap-4">
      <StudentCertificateForm />
      {certs.length > 0 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {certs.map((c) => (
            <article key={c.id} className="flex flex-col gap-2 rounded-2xl border border-app-border bg-white p-4">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-[14.5px] font-semibold text-app-charcoal">{pretty(c.cert_type)}</h3>
                <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusTone(c.status)}`}>
                  {pretty(c.status)}
                </span>
              </div>
              {c.purpose && <p className="text-[12.5px] text-app-muted">{c.purpose}</p>}
              <p className="mt-auto text-[11.5px] text-app-muted">
                Requested {new Date(c.requested_on).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                {c.issued_on ? ` · Issued ${new Date(c.issued_on).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}` : ""}
              </p>
            </article>
          ))}
        </div>
      )}
    </section>
  );

  const surveysPanel = (
    <section className="flex flex-col gap-4">
      <div>
        <h2 className="font-lp-display text-[20px] font-semibold text-[var(--m-ink)]">Open college surveys</h2>
        <p className="text-[13px] text-app-muted">Rate your campus experience. Your responses help the college improve.</p>
      </div>
      {surveys.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-app-border bg-white px-6 py-10 text-center text-[13px] text-app-muted">
          No open surveys right now.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {surveys.map((s) => {
            const v = voteMap.get(s.id);
            return (
              <StudentSurveyCard
                key={s.id}
                survey={{
                  id: s.id,
                  title: s.title,
                  closesOn: s.closes_on ? new Date(s.closes_on).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : null,
                }}
                existingRating={v?.rating ?? null}
                existingComment={v?.comment ?? null}
              />
            );
          })}
        </div>
      )}
    </section>
  );

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 py-2">
      <header>
        <h1 className="font-lp-display text-[30px] font-bold leading-tight tracking-tight text-[var(--m-ink)] sm:text-[36px]">
          Student Services
        </h1>
        <p className="mt-1 text-[14px] text-app-muted">
          Request college certificates, rate open campus surveys{isHostelResident ? ", and raise hostel complaints" : ""}.
        </p>
      </header>

      <StudentServicesTabs
        initialTab={sp.tab}
        isHostelResident={isHostelResident}
        hasBusPass={hasBusPass}
        gatePassCount={activeGatePassCount}
        openHostelCount={openHostelCount}
        surveyCount={surveys.length}
        certificatesPanel={certificatesPanel}
        surveysPanel={surveysPanel}
        campusPanel={<CampusLifePanel clubs={clubs} events={events} scholarships={scholarships} />}
        concernsPanel={<ConcernCard defaultOpen />}
        passesPanel={<StudentGatePassesPanel passes={studentGatePasses} />}
        transportPanel={transportInfo ? <StudentTransportCard info={transportInfo} /> : undefined}
        hostelPanel={
          hostelInfo ? (
            <StudentHostelComplaintForm hostel={hostelInfo} complaints={hostelComplaints} />
          ) : undefined
        }
      />
    </div>
  );
}
