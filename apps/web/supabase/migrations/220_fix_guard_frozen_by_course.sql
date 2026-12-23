-- guard_frozen_by_course() read NEW.status in a single AND chain. Postgres does not promise left-to-right evaluation of that chain, and
-- course_units / unit_topics / course_outcomes / lab_experiments have no status column, so inserting a unit failed with
-- 'record "new" has no field "status"'. The status check now sits inside its own IF, reached only for the two mapping tables.
-- Behaviour is otherwise identical.
create or replace function public.guard_frozen_by_course() returns trigger
language plpgsql
set search_path to 'public', 'pg_temp'
as $$
declare c_old uuid; c_new uuid;
begin
  if tg_op = 'INSERT' and tg_table_name in ('course_skill_mappings', 'course_outcome_skill_mappings') then
    if new.status = 'SUGGESTED' and new.mapping_source = 'AI_SUGGESTED' then
      return new;
    end if;
  end if;
  if tg_op <> 'INSERT' then
    select import_id into c_old from public.courses where id = old.course_id;
  end if;
  if tg_op <> 'DELETE' then
    select import_id into c_new from public.courses where id = new.course_id;
  end if;
  if (c_old is not null and public.curriculum_import_is_frozen(c_old)) or (c_new is not null and public.curriculum_import_is_frozen(c_new)) then
    raise exception 'This curriculum is published and cannot be edited; create a new import instead.' using errcode = 'check_violation';
  end if;
  return coalesce(new, old);
end $$;
