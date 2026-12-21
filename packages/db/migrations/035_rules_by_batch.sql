-- 035: rules by admission batch. A university's regulations belong to the batch that joined under them (JNTUK R20, R23...), so a rule set can
-- say "applies to students admitted from this academic year". A student keeps their batch's rules for the whole course, and a newly added
-- academic year inherits the latest rules until the college sets new ones.

alter table acad.rule_sets add column from_year_id uuid;
alter table acad.rule_sets add foreign key (college_id, from_year_id) references acad.academic_years(college_id, id);
drop index acad.rule_sets_scope;
create unique index rule_sets_scope on acad.rule_sets (college_id, coalesce(degree_id, '00000000-0000-0000-0000-000000000000'::uuid),
  coalesce(program_id, '00000000-0000-0000-0000-000000000000'::uuid), coalesce(from_year_id, '00000000-0000-0000-0000-000000000000'::uuid));

drop function acad.attendance_min(uuid);
drop function acad.rules_for(uuid);

-- The version in force for a program and an admission batch. The most specific scope wins (program, then degree, then college); within a scope,
-- the latest batch rule that is not after the student's batch wins; a rule set for all batches is the fallback. No batch given means batch rules do not apply.
create function acad.rule_version_for(p_program uuid, p_batch uuid default null) returns uuid language sql stable as $$
  select v.id from acad.rule_versions v join acad.rule_sets rs on rs.id = v.rule_set_id left join acad.academic_years fy on fy.id = rs.from_year_id
   where v.status = 'published'
     and (rs.program_id = p_program
          or (rs.program_id is null and rs.degree_id is not null and rs.degree_id = (select degree_id from acad.programs where id = p_program))
          or (rs.program_id is null and rs.degree_id is null))
     and (rs.from_year_id is null or fy.starts_on <= (select starts_on from acad.academic_years where id = p_batch))
   order by (rs.program_id is not null) desc, (rs.degree_id is not null) desc, fy.starts_on desc nulls last limit 1;
$$;
create function acad.rules_for(p_program uuid, p_batch uuid default null) returns jsonb language sql stable as $$
  select config from acad.rule_versions where id = acad.rule_version_for(p_program, p_batch);
$$;
create function acad.attendance_min(p_program uuid, p_batch uuid default null) returns numeric language sql stable as $$
  select coalesce((acad.rules_for(p_program, p_batch)->'attendance'->>'minimumPercent')::numeric, 75);
$$;

-- A class (section) is one cohort: its batch is the earliest admission year among its students.
create function acad.section_batch(p_section uuid) returns uuid language sql stable as $$
  select s.academic_year_id from acad.section_students ss join sis.students s on s.id = ss.student_id join acad.academic_years y on y.id = s.academic_year_id
   where ss.section_id = p_section order by y.starts_on limit 1;
$$;
grant execute on function acad.rule_version_for(uuid, uuid), acad.rules_for(uuid, uuid), acad.attendance_min(uuid, uuid), acad.section_batch(uuid) to erp_app;
