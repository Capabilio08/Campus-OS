-- Enable Finance module visibility for Principal and Vice Principal roles alongside Chairman, CEO, and Director.
alter table platform.colleges
  alter column campus_money_roles set default array['chairman','ceo','director','principal','vice_principal'];

update platform.colleges
set campus_money_roles = array(
  select distinct r from unnest(campus_money_roles || array['principal','vice_principal']) as r
)
where not (campus_money_roles @> array['principal','vice_principal']);
