-- 026: the application no longer records a reservation or caste category anywhere.
-- Seats become one number per program and year; students and applications lose the category columns.

-- one seat count per program and year: add up what the per-category rows held
update adm.seat_matrix s set seats = t.total
  from (select program_id, academic_year_id, sum(seats)::int as total, min(id::text)::uuid as keep from adm.seat_matrix group by 1, 2) t
 where s.program_id = t.program_id and s.academic_year_id = t.academic_year_id and s.id = t.keep;
delete from adm.seat_matrix s using (select program_id, academic_year_id, min(id::text)::uuid as keep from adm.seat_matrix group by 1, 2) t
 where s.program_id = t.program_id and s.academic_year_id = t.academic_year_id and s.id <> t.keep;
alter table adm.seat_matrix drop column category;
alter table adm.seat_matrix add constraint seat_matrix_one_per_program_year unique (program_id, academic_year_id);

alter table adm.applications drop column category, drop column allotted_category;
alter table sis.students drop column category;

-- the caste certificate is no longer a document type, here or for colleges created later
delete from docs.document_events where document_id in (select id from docs.documents where type_code = 'category_certificate');
delete from docs.documents where type_code = 'category_certificate';
delete from docs.document_types where code = 'category_certificate';
create or replace function platform.seed_document_types(p_college uuid) returns void
language sql security definer set search_path = docs, pg_temp as $$
  insert into docs.document_types(college_id, code, label, applies_to, required) values
    (p_college, 'photo',                 'Passport-size photograph',      'application', true),
    (p_college, 'marksheet_10',          'Class 10 marksheet',            'application', true),
    (p_college, 'id_proof',              'Government ID proof',           'application', true),
    (p_college, 'marksheet_12',          'Class 12 marksheet',            'application', false),
    (p_college, 'transfer_certificate',  'Transfer certificate',          'application', false),
    (p_college, 'profile_photo',         'Profile photograph',            'student',     false),
    (p_college, 'profile_photo',         'Profile photograph',            'staff',       false)
  on conflict do nothing
$$;
