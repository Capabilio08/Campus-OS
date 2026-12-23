-- Where a staff member's work can be found: Google Scholar, ORCID, LinkedIn, a personal or lab page.
alter table hr.staff_profiles add column if not exists scholar_url text check (scholar_url is null or (length(scholar_url) <= 300 and scholar_url ~* '^https?://[^\s]+$'));
alter table hr.staff_profiles add column if not exists orcid text check (orcid is null or orcid ~ '^[0-9]{4}-[0-9]{4}-[0-9]{4}-[0-9]{3}[0-9X]$');
alter table hr.staff_profiles add column if not exists linkedin_url text check (linkedin_url is null or (length(linkedin_url) <= 300 and linkedin_url ~* '^https?://[^\s]+$'));
alter table hr.staff_profiles add column if not exists website_url text check (website_url is null or (length(website_url) <= 300 and website_url ~* '^https?://[^\s]+$'));
