-- Lesson practice for SQL (and later HTML): three graded tasks per lesson, written ahead of time and proven on the real engine. The server records which task a
-- learner passed; a step's practice counts as done once enough of its tasks are passed. Service-role only, like the other progress tables.
create table public.language_practice_passes (
  user_id uuid not null references public.profiles(id) on delete cascade,
  track text not null check (track in ('c', 'java', 'python', 'cpp', 'sql', 'html', 'javascript', 'csharp')),
  lesson_key text not null check (char_length(lesson_key) between 1 and 80),
  task_index integer not null check (task_index between 0 and 9),
  passed_at timestamptz not null default now(),
  primary key (user_id, track, lesson_key, task_index)
);

alter table public.language_practice_passes enable row level security;
revoke all on public.language_practice_passes from anon, authenticated;
