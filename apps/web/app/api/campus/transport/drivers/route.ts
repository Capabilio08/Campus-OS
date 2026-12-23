import { NextResponse } from "next/server";
import { campusAdmin } from "@/lib/campus/auth";
import { campusQueryParams } from "@/lib/campus/db";
import { decryptPii } from "@/lib/campus/pii-read";

export interface DriverSearchHit {
  staffId: string | null;
  name: string;
  phone: string | null;
  source: "staff" | "route";
  detail: string;
}

/** Strict driver-only search: returns ONLY staff with driver designation or existing route drivers.
 * Non-driver staff (faculty, lab technicians, office assistants, etc.) are intentionally excluded. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 60);
  if (q.length < 1) return NextResponse.json({ results: [] });

  try {
    const { collegeId } = await campusAdmin();
    const like = `%${q.replace(/[%_]/g, "")}%`;

    const [staffDrivers, routeDrivers] = await Promise.all([
      campusQueryParams<{
        id: string;
        full_name: string;
        designation: string | null;
        employee_no: string | null;
        phone_enc: string | null;
      }>(
        `select h.id, u.full_name, h.designation, h.employee_no, h.phone_enc
           from hr.staff h
           join platform.users u on u.id=h.user_id
          where h.college_id=$1
            and h.status='active'
            and h.designation ilike '%driver%'
            and (u.full_name ilike $2 or h.employee_no ilike $2)
          order by u.full_name
          limit 10`,
        [collegeId, like]
      ),
      campusQueryParams<{
        driver_staff_id: string | null;
        driver_name: string;
        driver_phone: string | null;
        vehicle_no: string | null;
        route_name: string;
      }>(
        `select distinct on (lower(trim(driver_name)))
                driver_staff_id, driver_name, driver_phone, vehicle_no, name route_name
           from transport.routes
          where college_id=$1
            and driver_name is not null
            and trim(driver_name) <> ''
            and (driver_name ilike $2 or driver_phone ilike $2)
          order by lower(trim(driver_name)), driver_phone nulls last
          limit 10`,
        [collegeId, like]
      ),
    ]);

    const seen = new Set<string>();
    const results: DriverSearchHit[] = [];

    for (const s of staffDrivers) {
      const key = s.full_name.trim().toLowerCase();
      seen.add(key);
      results.push({
        staffId: s.id,
        name: s.full_name,
        phone: decryptPii(s.phone_enc),
        source: "staff",
        detail: [s.designation ?? "Driver", s.employee_no].filter(Boolean).join(" · "),
      });
    }

    for (const r of routeDrivers) {
      const key = r.driver_name.trim().toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      results.push({
        staffId: r.driver_staff_id,
        name: r.driver_name,
        phone: r.driver_phone,
        source: "route",
        detail: [r.vehicle_no, r.route_name].filter(Boolean).join(" · ") || "Assigned driver",
      });
    }

    return NextResponse.json({ results: results.slice(0, 12) });
  } catch {
    return NextResponse.json({ results: [] }, { status: 403 });
  }
}
