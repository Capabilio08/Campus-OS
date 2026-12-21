-- Applications record both parents and one parent contact number; enrolment turns them into guardian rows.
alter table adm.applications
  add column father_name text,
  add column mother_name text,
  add column parent_phone_enc text;
