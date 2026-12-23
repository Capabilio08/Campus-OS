-- 238_hostel_complaints_ecosystem.sql
-- Links student-filed hostel complaints to College Admin (campus_ops.complaints)
-- and stores an optional resolution note shown back to the student.

alter table hostel.complaints
  add column if not exists resolution_note text,
  add column if not exists linked_ops_complaint_id uuid references campus_ops.complaints(id) on delete set null;

create index if not exists idx_hostel_complaints_college_status_created
  on hostel.complaints (college_id, status, created_at desc);

create index if not exists idx_hostel_complaints_linked_ops
  on hostel.complaints (linked_ops_complaint_id)
  where linked_ops_complaint_id is not null;
