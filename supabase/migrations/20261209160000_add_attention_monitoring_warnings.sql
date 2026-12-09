alter table public.warning_events
  drop constraint if exists warning_events_event_type_check;

alter table public.warning_events
  add constraint warning_events_event_type_check
  check (event_type in (
    'tab_hidden',
    'fullscreen_exit',
    'camera_stopped',
    'camera_unavailable',
    'looking_away',
    'face_not_visible'
  ));

create or replace function public.record_exam_warning(
  p_attempt_id uuid,
  p_event_type text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_attempt public.attempts%rowtype;
  v_exam public.exams%rowtype;
  v_count integer;
  v_result jsonb;
begin
  if p_event_type not in (
    'tab_hidden',
    'fullscreen_exit',
    'camera_stopped',
    'camera_unavailable',
    'looking_away',
    'face_not_visible'
  ) then
    raise exception 'Invalid monitoring event';
  end if;

  select * into v_attempt from public.attempts
  where id = p_attempt_id and user_id = auth.uid() for update;
  if not found or v_attempt.status <> 'in_progress' then
    raise exception 'Attempt is not active';
  end if;
  if v_attempt.expires_at <= now() then
    v_result := public._submit_attempt(p_attempt_id, 'timeout');
    return jsonb_build_object('count', 0, 'submitted', true, 'result', v_result);
  end if;

  insert into public.warning_events (attempt_id, user_id, event_type)
  values (p_attempt_id, auth.uid(), p_event_type);
  select count(*)::integer into v_count from public.warning_events
  where attempt_id = p_attempt_id
    and event_type in (
      'tab_hidden',
      'fullscreen_exit',
      'camera_stopped',
      'looking_away',
      'face_not_visible'
    );
  select e.* into v_exam from public.exams e
  join public.papers p on p.exam_id = e.id
  where p.id = v_attempt.paper_id;

  if v_count >= v_exam.max_violations then
    v_result := public._submit_attempt(p_attempt_id, 'violation');
    return jsonb_build_object('count', v_count, 'submitted', true, 'result', v_result);
  end if;
  return jsonb_build_object('count', v_count, 'submitted', false, 'result', null);
end;
$$;
