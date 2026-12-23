-- Students and staff can now raise a concern themselves. Each case gets a number so even an anonymous reporter can check progress.
alter table campus_ops.complaints add column if not exists case_no text;
alter table campus_ops.complaints add column if not exists source text not null default 'office' check (source in ('office','student','staff'));
create unique index if not exists complaints_case_no_unique on campus_ops.complaints (college_id, case_no) where case_no is not null;
