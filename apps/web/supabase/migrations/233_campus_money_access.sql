-- Campus OS: who may see fees, expenses and salaries. Roles listed here (plus the ERP finance role, once finance logins exist) see money; everyone else never does.
alter table platform.colleges add column if not exists campus_money_roles text[] not null default array['chairman','ceo','director'];
