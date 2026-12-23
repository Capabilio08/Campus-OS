-- Passes made before pass codes were stored have no code, so scanning them found nothing. Give each one the code the screen already shows.
update campus_ops.gate_passes set pass_code = 'GP-' || upper(left(id::text, 8)) where pass_code is null;
create unique index if not exists gate_passes_code_unique on campus_ops.gate_passes (college_id, upper(pass_code)) where pass_code is not null;
