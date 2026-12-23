-- 244_academics_exams_invigilators.sql
-- Adds break/timing flexibility on acad.periods and exam type, timings,
-- section scope, and invigilator assignment/notification tracking on exam.schedule.

alter table acad.periods
  add column if not exists is_break boolean not null default false;

alter table exam.schedule
  add column if not exists exam_type text not null default 'semester_final',
  add column if not exists starts_at text,
  add column if not exists ends_at text,
  add column if not exists section_id uuid references acad.sections(id) on delete set null,
  add column if not exists invigilator_user_id uuid references platform.users(id) on delete set null,
  add column if not exists invigilator_name text,
  add column if not exists notes text,
  add column if not exists notified_at timestamptz;

create index if not exists idx_exam_schedule_college_date
  on exam.schedule (college_id, exam_on asc);

create index if not exists idx_exam_schedule_invigilator
  on exam.schedule (college_id, invigilator_user_id)
  where invigilator_user_id is not null;
