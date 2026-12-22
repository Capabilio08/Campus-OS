-- Student ratings & responses for college surveys (one rating per student per survey).
create table if not exists campus_ops.survey_responses (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  survey_id uuid not null references campus_ops.surveys(id) on delete cascade,
  student_id uuid not null references sis.students(id) on delete cascade,
  rating int not null check (rating between 1 and 5),
  comment text check (comment is null or length(comment) <= 1000),
  created_at timestamptz not null default now(),
  unique (survey_id, student_id)
);

create index if not exists idx_survey_responses_survey on campus_ops.survey_responses(survey_id);
