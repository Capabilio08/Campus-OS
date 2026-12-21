-- 020: what a staff member says about themselves. Only they can write it; everyone with staff access can read it.
create table hr.staff_profiles (
  user_id uuid primary key references platform.users(id),
  college_id uuid not null references platform.colleges(id),
  headline text check (headline is null or length(headline) <= 120),
  bio text check (bio is null or length(bio) <= 1200),
  expertise text[] not null default '{}' check (cardinality(expertise) <= 12),
  qualifications text check (qualifications is null or length(qualifications) <= 300),
  experience_years int check (experience_years is null or experience_years between 0 and 60),
  office_room text check (office_room is null or length(office_room) <= 40),
  office_hours text check (office_hours is null or length(office_hours) <= 120),
  linkedin_url text check (linkedin_url is null or linkedin_url ~ '^https?://'),
  updated_at timestamptz not null default now()
);
alter table hr.staff_profiles enable row level security;
alter table hr.staff_profiles force row level security;
create policy tenant_isolation on hr.staff_profiles using (college_id = platform.current_college()) with check (college_id = platform.current_college());
create policy own_insert on hr.staff_profiles as restrictive for insert with check (user_id = platform.current_user_id());
create policy own_update on hr.staff_profiles as restrictive for update using (user_id = platform.current_user_id()) with check (user_id = platform.current_user_id());
grant select, insert, update on hr.staff_profiles to erp_app;
