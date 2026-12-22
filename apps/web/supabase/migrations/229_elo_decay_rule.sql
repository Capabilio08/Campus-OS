-- The ledger only accepts sources listed in elo_rules (elo_events.source references it). 228 added decay without listing it, so every decay would have
-- been rejected. The deltas mirror lib/elo/decay.ts; apply_elo_decay takes its amounts as arguments and does not read them.
insert into public.elo_rules (source, correct_delta, incorrect_delta, min_rating) values ('DECAY', 0, -2, 400) on conflict (source) do nothing;
