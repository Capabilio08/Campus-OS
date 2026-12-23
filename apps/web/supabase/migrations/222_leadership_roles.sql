-- Leadership roles for the college workspace. `ceo` already exists in app_role; add the rest. These roles are view-only
-- (lib/org/roles.ts maps them to the "leader" kind: students, insights and outcomes, nothing that changes data) and may open the
-- Faculty page to see how staff are doing.
alter type public.app_role add value if not exists 'dean';
alter type public.app_role add value if not exists 'director';
alter type public.app_role add value if not exists 'chairman';
