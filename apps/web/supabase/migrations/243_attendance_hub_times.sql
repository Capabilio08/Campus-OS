-- 243_attendance_hub_times.sql
-- Adds real login (check_in_at) and logout (check_out_at) timestamps to
-- hr.staff_attendance for end-to-end staff attendance tracking.

alter table hr.staff_attendance
  add column if not exists check_in_at timestamptz,
  add column if not exists check_out_at timestamptz;

create index if not exists idx_att_sessions_college_date_period
  on att.sessions (college_id, held_on desc, period);

create index if not exists idx_hr_staff_att_college_day
  on hr.staff_attendance (college_id, day desc);
