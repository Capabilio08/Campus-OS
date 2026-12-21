-- 043: company visits carry the same details as on capabilio.online, so the two can describe one visit the same way:
-- company website, type, visit date (optional), registration closes, where, branches it is open to, skills, eligibility, the package as the company shared it,
-- and the same status words (planned, registration open, completed, cancelled; ongoing is for the day itself).

alter table placement.companies add column website text check (website is null or (char_length(website) <= 300 and website ~* '^https?://[^\s]+$'));

alter table placement.drives drop constraint drives_status_check;
update placement.drives set status = 'registration_open' where status = 'upcoming';
alter table placement.drives add constraint drives_status_check check (status in ('planned', 'registration_open', 'ongoing', 'completed', 'cancelled'));
alter table placement.drives alter column status set default 'registration_open';
alter table placement.drives alter column ctc_lpa drop not null;
alter table placement.drives alter column drive_on drop not null;

alter table placement.drives
  add column registration_closes date,
  add column visit_type text not null default 'job' check (visit_type in ('job', 'internship', 'competition', 'referral')),
  add column venue text check (venue is null or char_length(venue) <= 120),
  add column eligible_branches text[] not null default '{}',
  add column skills text[] not null default '{}',
  add column eligibility text check (eligibility is null or char_length(eligibility) <= 1000),
  add column package_text text check (package_text is null or char_length(package_text) <= 100);
