-- Skill decay: one small, at-most-once-a-day loss on a student's main-role ELO. It writes the same ledger every other change writes, so every page that
-- reads student_career_elo moves together. The server decides who is idle; this only applies the loss safely. Service-role only.
create or replace function public.apply_elo_decay(p_student uuid, p_career uuid, p_points int, p_floor int, p_day date)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := md5(p_student::text || p_career::text || p_day::text)::uuid;
  v_prev int; v_new int;
begin
  if p_points <= 0 then raise exception 'invalid_points'; end if;
  select rating into v_prev from public.student_career_elo where student_id = p_student and career_id = p_career for update;
  if not found or v_prev <= p_floor then return 0; end if;
  if exists (select 1 from public.elo_events where source = 'DECAY' and source_id = v_id) then return 0; end if;
  v_new := greatest(p_floor, v_prev - p_points);
  insert into public.elo_events (student_id, career_id, source, source_id, previous_rating, change, new_rating, reason)
  values (p_student, p_career, 'DECAY', v_id, v_prev, v_new - v_prev, v_new, 'Skill decay: no learning or proof for more than 14 days');
  update public.student_career_elo set rating = v_new, updated_at = now() where student_id = p_student and career_id = p_career;
  return v_new - v_prev;
end $$;
revoke all on function public.apply_elo_decay(uuid, uuid, int, int, date) from public, anon, authenticated;
