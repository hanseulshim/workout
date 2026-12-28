-- Per-set details: a measured result (jump height, distance, stretch depth, RSI),
-- reps in reserve, a short note, and a tag that marks warm-up or test sets.
-- All nullable, so existing rows and older clients are unaffected.

alter table workout_sets
  add column if not exists result      numeric,
  add column if not exists result_unit text,
  add column if not exists rir         smallint,
  add column if not exists note        text,
  add column if not exists tag         text;

alter table workout_sets
  add constraint workout_sets_result_unit_check check (result_unit in ('in', 'cm', 'rsi')),
  add constraint workout_sets_result_has_unit check ((result is null) = (result_unit is null)),
  add constraint workout_sets_rir_check check (rir between 0 and 10),
  add constraint workout_sets_note_length_check check (char_length(note) <= 280),
  add constraint workout_sets_tag_check check (tag in ('warmup', 'test'));

comment on column workout_sets.result is 'Measured outcome of the set (e.g. rim-touch height, broad-jump distance, pancake depth).';
comment on column workout_sets.result_unit is 'Unit for result: in, cm, or rsi (reactive strength index, unitless).';
comment on column workout_sets.rir is 'Reps in reserve reported for the set.';
comment on column workout_sets.tag is 'warmup (excluded from trends and records) or test (a benchmark set to compare across retests). Null = working set.';

-- Prefill and "last set" displays should come from working sets, not warm-ups.
-- The return type changes, so the function has to be dropped and recreated.
drop function if exists public.get_user_last_sets(uuid);

create function public.get_user_last_sets(p_user_id uuid)
returns table (
  exercise_id      uuid,
  weight           numeric,
  reps             integer,
  duration_seconds integer,
  weight_unit      weight_unit,
  log_type         log_type,
  result           numeric,
  result_unit      text
)
language sql stable security definer set search_path = public
as $$
  select distinct on (ws.exercise_id)
    ws.exercise_id,
    ws.weight,
    ws.reps,
    ws.duration_seconds,
    ws.weight_unit,
    e.log_type,
    ws.result,
    ws.result_unit
  from workout_sets ws
  inner join workout_sessions s on ws.session_id = s.id
  inner join exercises e        on ws.exercise_id = e.id
  where s.user_id = auth.uid()
    and s.user_id = p_user_id
    and ws.tag is distinct from 'warmup'
  order by ws.exercise_id, ws.completed_at desc;
$$;
