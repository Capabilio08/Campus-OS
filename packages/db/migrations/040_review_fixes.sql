-- 040: hardening after review.
-- 1. A fee the system waived (because a student moved out of the hostel or off the bus) is marked, so a later move back reopens only those,
--    never a waiver finance granted by hand.
-- 2. A login whose only role is "student" is fenced out of staff-only tables in the database itself, not just by API permissions.

alter table fin.fee_ledger add column auto_waived boolean not null default false;

do $$ declare t text; begin
  foreach t in array array['fin.fee_plans', 'adm.applications', 'adm.application_events', 'hr.staff', 'hostel.blocks', 'hostel.rooms', 'hostel.complaints',
                           'transport.routes', 'transport.stops', 'transport.route_papers', 'fin.vendors', 'fin.budgets', 'fin.salary_structures', 'fin.expense_settings', 'fin.payroll_runs'] loop
    if to_regclass(t) is not null then
      execute format($p$create policy student_fence on %s as restrictive using (not (select platform.is_student_only()))$p$, t);
    end if;
  end loop;
end $$;
