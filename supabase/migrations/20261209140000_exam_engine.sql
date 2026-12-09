create extension if not exists pg_cron with schema pg_catalog;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text not null default '',
  role text not null default 'student' check (role in ('student', 'admin')),
  created_at timestamptz not null default now()
);

create table public.exams (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  description text not null default '',
  access_type text not null check (access_type in ('free', 'paid')),
  duration_seconds integer not null check (duration_seconds between 60 and 86400),
  max_violations integer not null default 5 check (max_violations between 1 and 20),
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.papers (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams (id) on delete cascade,
  title text not null,
  week_start date,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  duration_seconds integer check (duration_seconds between 60 and 86400),
  question_count integer not null default 0 check (question_count >= 0),
  price_minor integer not null default 0 check (price_minor between 0 and 9999),
  currency text not null default 'INR' check (currency = 'INR'),
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (exam_id, week_start),
  check (ends_at is null or ends_at > starts_at)
);

create table public.questions (
  id uuid primary key default gen_random_uuid(),
  paper_id uuid not null references public.papers (id) on delete cascade,
  position integer not null check (position > 0),
  prompt text not null,
  marks numeric(8, 2) not null default 1 check (marks > 0),
  negative_marks numeric(8, 2) not null default 0 check (negative_marks >= 0),
  unique (paper_id, position)
);

create table public.question_options (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions (id) on delete cascade,
  position integer not null check (position > 0),
  label text not null,
  body text not null,
  unique (question_id, position)
);

create table public.question_keys (
  question_id uuid primary key references public.questions (id) on delete cascade,
  correct_option_id uuid not null references public.question_options (id) on delete cascade,
  explanation text not null default ''
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete restrict,
  paper_id uuid not null references public.papers (id) on delete restrict,
  provider text not null default 'razorpay' check (provider in ('razorpay')),
  provider_order_id text unique,
  provider_payment_id text unique,
  amount_minor integer not null check (amount_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  status text not null default 'pending' check (status in ('pending', 'verified', 'failed')),
  created_at timestamptz not null default now(),
  verified_at timestamptz
);

create unique index payments_one_entitlement_per_user_paper
  on public.payments (user_id, paper_id) where status = 'verified';
create unique index payments_one_pending_order_per_user_paper
  on public.payments (user_id, paper_id) where status = 'pending';

create table public.attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete restrict,
  paper_id uuid not null references public.papers (id) on delete restrict,
  access_type text not null check (access_type in ('free', 'paid')),
  status text not null default 'in_progress' check (status in ('in_progress', 'submitted')),
  started_at timestamptz not null default now(),
  expires_at timestamptz not null,
  submitted_at timestamptz,
  submission_reason text check (submission_reason in ('manual', 'timeout', 'violation')),
  reviewed_question_ids uuid[] not null default '{}',
  unique (id, user_id),
  check ((status = 'in_progress' and submitted_at is null) or (status = 'submitted' and submitted_at is not null))
);

create unique index attempts_one_time_paid_paper
  on public.attempts (user_id, paper_id) where access_type = 'paid';

create unique index attempts_one_active_attempt
  on public.attempts (user_id, paper_id) where status = 'in_progress';

create table public.answers (
  attempt_id uuid not null references public.attempts (id) on delete restrict,
  question_id uuid not null references public.questions (id) on delete restrict,
  selected_option_id uuid references public.question_options (id) on delete restrict,
  updated_at timestamptz not null default now(),
  primary key (attempt_id, question_id)
);

create table public.results (
  attempt_id uuid primary key references public.attempts (id) on delete restrict,
  total_questions integer not null,
  answered_count integer not null,
  correct_count integer not null,
  incorrect_count integer not null,
  unanswered_count integer not null,
  score numeric(10, 2) not null,
  maximum_score numeric(10, 2) not null,
  percentage numeric(7, 2) not null,
  accuracy numeric(7, 2) not null,
  created_at timestamptz not null default now()
);

create table public.warning_events (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.attempts (id) on delete restrict,
  user_id uuid not null references public.profiles (id) on delete restrict,
  event_type text not null check (event_type in ('tab_hidden', 'fullscreen_exit', 'camera_stopped', 'camera_unavailable')),
  created_at timestamptz not null default now()
);

create index attempts_user_paper_status on public.attempts (user_id, paper_id, status);
create index warning_events_attempt_created on public.warning_events (attempt_id, created_at);

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger exams_touch_updated_at before update on public.exams
for each row execute function public.touch_updated_at();

create trigger papers_touch_updated_at before update on public.papers
for each row execute function public.touch_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', '')
  );
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin'
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

alter table public.profiles enable row level security;
alter table public.exams enable row level security;
alter table public.papers enable row level security;
alter table public.questions enable row level security;
alter table public.question_options enable row level security;
alter table public.question_keys enable row level security;
alter table public.payments enable row level security;
alter table public.attempts enable row level security;
alter table public.answers enable row level security;
alter table public.results enable row level security;
alter table public.warning_events enable row level security;

create policy "Profiles are visible to their owner and admins"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));

create policy "Published exams are visible"
  on public.exams for select to anon, authenticated
  using (is_published or (select public.is_admin()));

create policy "Published papers are visible"
  on public.papers for select to anon, authenticated
  using (
    (is_published and starts_at <= now() and (ends_at is null or ends_at > now())
      and exists (select 1 from public.exams e where e.id = exam_id and e.is_published))
    or (select public.is_admin())
  );

create policy "Questions are visible only during an active attempt"
  on public.questions for select to authenticated
  using (
    (select public.is_admin())
    or exists (
      select 1 from public.attempts a
      where a.user_id = (select auth.uid())
        and a.paper_id = questions.paper_id
        and a.status = 'in_progress'
        and a.expires_at > now()
    )
  );

create policy "Options are visible only during an active attempt"
  on public.question_options for select to authenticated
  using (
    (select public.is_admin())
    or exists (
      select 1 from public.questions q
      join public.attempts a on a.paper_id = q.paper_id
      where q.id = question_id
        and a.user_id = (select auth.uid())
        and a.status = 'in_progress'
        and a.expires_at > now()
    )
  );

create policy "Payment history is visible to owner and admins"
  on public.payments for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create policy "Attempts are visible to owner and admins"
  on public.attempts for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create policy "Answers are visible to their attempt owner and admins"
  on public.answers for select to authenticated
  using (
    exists (
      select 1 from public.attempts a
      where a.id = attempt_id
        and (a.user_id = (select auth.uid()) or (select public.is_admin()))
    )
  );

create policy "Results are visible to owner and admins"
  on public.results for select to authenticated
  using (
    exists (
      select 1 from public.attempts a
      where a.id = attempt_id
        and (a.user_id = (select auth.uid()) or (select public.is_admin()))
    )
  );

create policy "Warnings are visible to owner and admins"
  on public.warning_events for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

revoke all on public.profiles, public.exams, public.papers, public.questions,
  public.question_options, public.question_keys, public.payments, public.attempts,
  public.answers, public.results, public.warning_events from anon, authenticated;

grant select (id, email, full_name, role, created_at) on public.profiles to authenticated;
grant select on public.exams, public.papers to anon, authenticated;
grant select (id, paper_id, position, prompt, marks, negative_marks)
  on public.questions to authenticated;
grant select (id, question_id, position, label, body)
  on public.question_options to authenticated;
grant select (id, user_id, paper_id, access_type, status, started_at, expires_at,
  submitted_at, submission_reason, reviewed_question_ids) on public.attempts to authenticated;
grant select (attempt_id, question_id, selected_option_id, updated_at)
  on public.answers to authenticated;
grant select (attempt_id, total_questions, answered_count, correct_count,
  incorrect_count, unanswered_count, score, maximum_score, percentage, accuracy, created_at)
  on public.results to authenticated;
grant select (id, user_id, paper_id, provider, provider_order_id, provider_payment_id,
  amount_minor, currency, status, created_at, verified_at) on public.payments to authenticated;
grant select (id, attempt_id, user_id, event_type, created_at)
  on public.warning_events to authenticated;

create or replace function public._submit_attempt(
  p_attempt_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_attempt public.attempts%rowtype;
  v_total integer;
  v_answered integer;
  v_correct integer;
  v_score numeric(10, 2);
  v_maximum numeric(10, 2);
  v_result public.results%rowtype;
begin
  select * into v_attempt from public.attempts
  where id = p_attempt_id for update;

  if not found then
    raise exception 'Attempt not found';
  end if;

  if v_attempt.status = 'submitted' then
    select * into v_result from public.results where attempt_id = p_attempt_id;
    return to_jsonb(v_result);
  end if;

  if p_reason = 'timeout' and now() < v_attempt.expires_at then
    raise exception 'The exam time has not expired';
  end if;

  select
    count(*)::integer,
    count(a.selected_option_id)::integer,
    count(*) filter (where a.selected_option_id = k.correct_option_id)::integer,
    coalesce(sum(
      case
        when a.question_id is null or a.selected_option_id is null then 0
        when a.selected_option_id = k.correct_option_id then q.marks
        else -q.negative_marks
      end
    ), 0),
    coalesce(sum(q.marks), 0)
  into v_total, v_answered, v_correct, v_score, v_maximum
  from public.questions q
  left join public.answers a
    on a.question_id = q.id and a.attempt_id = p_attempt_id
  left join public.question_keys k on k.question_id = q.id
  where q.paper_id = v_attempt.paper_id;

  update public.attempts
  set status = 'submitted',
      submitted_at = now(),
      submission_reason = p_reason
  where id = p_attempt_id;

  insert into public.results (
    attempt_id, total_questions, answered_count, correct_count,
    incorrect_count, unanswered_count, score, maximum_score, percentage, accuracy
  )
  values (
    p_attempt_id,
    v_total,
    v_answered,
    v_correct,
    v_answered - v_correct,
    v_total - v_answered,
    v_score,
    v_maximum,
    case when v_maximum = 0 then 0 else greatest(0, least(100, v_score / v_maximum * 100)) end,
    case when v_answered = 0 then 0 else v_correct::numeric / v_answered * 100 end
  )
  on conflict (attempt_id) do nothing;

  select * into v_result from public.results where attempt_id = p_attempt_id;
  return to_jsonb(v_result);
end;
$$;

revoke all on function public._submit_attempt(uuid, text) from public, anon, authenticated;

create or replace function public.start_exam(p_paper_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_paper public.papers%rowtype;
  v_exam public.exams%rowtype;
  v_attempt public.attempts%rowtype;
  v_duration integer;
  v_question_count integer;
begin
  if v_user_id is null then
    raise exception 'Sign in to start an exam';
  end if;

  select * into v_paper from public.papers where id = p_paper_id for update;
  if not found then
    raise exception 'Paper not found';
  end if;

  select * into v_exam from public.exams where id = v_paper.exam_id;
  if not v_exam.is_published or not v_paper.is_published
    or v_paper.starts_at > now()
    or (v_paper.ends_at is not null and v_paper.ends_at <= now()) then
    raise exception 'This paper is not currently available';
  end if;

  select count(*)::integer into v_question_count
  from public.questions where paper_id = p_paper_id;

  if v_exam.access_type = 'free' and v_question_count not in (10, 20) then
    raise exception 'A free paper must contain exactly 10 or 20 questions';
  end if;
  if v_question_count = 0 then
    raise exception 'This paper has no questions';
  end if;

  select * into v_attempt from public.attempts
  where user_id = v_user_id and paper_id = p_paper_id and status = 'in_progress'
  order by started_at desc limit 1 for update;
  if found then
    if v_attempt.expires_at <= now() then
      perform public._submit_attempt(v_attempt.id, 'timeout');
      return jsonb_build_object('attempt_id', v_attempt.id, 'expired', true);
    end if;
    return jsonb_build_object(
      'attempt_id', v_attempt.id, 'started_at', v_attempt.started_at,
      'expires_at', v_attempt.expires_at, 'resumed', true
    );
  end if;

  if v_exam.access_type = 'paid' then
    if not exists (
      select 1 from public.payments
      where user_id = v_user_id and paper_id = p_paper_id and status = 'verified'
    ) then
      raise exception 'A verified purchase is required for this paper';
    end if;
    if exists (
      select 1 from public.attempts
      where user_id = v_user_id and paper_id = p_paper_id and access_type = 'paid'
    ) then
      raise exception 'This paid paper has already been attempted';
    end if;
  end if;

  v_duration := coalesce(v_paper.duration_seconds, v_exam.duration_seconds);
  insert into public.attempts (user_id, paper_id, access_type, expires_at)
  values (v_user_id, p_paper_id, v_exam.access_type, least(
    now() + make_interval(secs => v_duration),
    coalesce(v_paper.ends_at, 'infinity'::timestamptz)
  ))
  returning * into v_attempt;

  return jsonb_build_object(
    'attempt_id', v_attempt.id, 'started_at', v_attempt.started_at,
    'expires_at', v_attempt.expires_at, 'resumed', false
  );
end;
$$;

create or replace function public.save_answer(
  p_attempt_id uuid,
  p_question_id uuid,
  p_option_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_attempt public.attempts%rowtype;
begin
  select * into v_attempt from public.attempts
  where id = p_attempt_id and user_id = auth.uid()
  for update;
  if not found then raise exception 'Attempt not found'; end if;

  if v_attempt.status <> 'in_progress' then raise exception 'This attempt is already submitted'; end if;
  if v_attempt.expires_at <= now() then
    perform public._submit_attempt(p_attempt_id, 'timeout');
    return jsonb_build_object('saved', false, 'submitted', true);
  end if;
  if not exists (
    select 1 from public.questions
    where id = p_question_id and paper_id = v_attempt.paper_id
  ) then raise exception 'Question does not belong to this paper'; end if;
  if p_option_id is not null and not exists (
    select 1 from public.question_options
    where id = p_option_id and question_id = p_question_id
  ) then raise exception 'Option does not belong to this question'; end if;

  insert into public.answers (attempt_id, question_id, selected_option_id, updated_at)
  values (p_attempt_id, p_question_id, p_option_id, now())
  on conflict (attempt_id, question_id)
  do update set selected_option_id = excluded.selected_option_id, updated_at = now();
  return jsonb_build_object('saved', true, 'submitted', false);
end;
$$;

create or replace function public.toggle_review(
  p_attempt_id uuid,
  p_question_id uuid
)
returns uuid[]
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_attempt public.attempts%rowtype;
begin
  select * into v_attempt from public.attempts
  where id = p_attempt_id and user_id = auth.uid() for update;
  if not found or v_attempt.status <> 'in_progress' or v_attempt.expires_at <= now() then
    raise exception 'This attempt is not active';
  end if;
  if not exists (
    select 1 from public.questions
    where id = p_question_id and paper_id = v_attempt.paper_id
  ) then raise exception 'Question does not belong to this paper'; end if;

  if p_question_id = any(v_attempt.reviewed_question_ids) then
    update public.attempts
    set reviewed_question_ids = array_remove(reviewed_question_ids, p_question_id)
    where id = p_attempt_id returning reviewed_question_ids into v_attempt.reviewed_question_ids;
  else
    update public.attempts
    set reviewed_question_ids = array_append(reviewed_question_ids, p_question_id)
    where id = p_attempt_id returning reviewed_question_ids into v_attempt.reviewed_question_ids;
  end if;
  return v_attempt.reviewed_question_ids;
end;
$$;

create or replace function public.submit_attempt(
  p_attempt_id uuid,
  p_reason text default 'manual'
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_attempt public.attempts%rowtype;
  v_reason text;
begin
  select * into v_attempt from public.attempts
  where id = p_attempt_id and user_id = auth.uid() for update;
  if not found then raise exception 'Attempt not found'; end if;
  if p_reason not in ('manual', 'timeout') then raise exception 'Invalid submission reason'; end if;
  v_reason := case when now() >= v_attempt.expires_at then 'timeout' else p_reason end;
  if v_attempt.status = 'in_progress' and v_reason = 'timeout' and now() < v_attempt.expires_at then
    raise exception 'The exam time has not expired';
  end if;
  return public._submit_attempt(p_attempt_id, v_reason);
end;
$$;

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
  if p_event_type not in ('tab_hidden', 'fullscreen_exit', 'camera_stopped', 'camera_unavailable') then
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
    and event_type in ('tab_hidden', 'fullscreen_exit');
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

create or replace function public.get_attempt_result(p_attempt_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_attempt public.attempts%rowtype;
  v_result public.results%rowtype;
  v_questions jsonb;
begin
  select * into v_attempt from public.attempts
  where id = p_attempt_id
    and (user_id = auth.uid() or (select public.is_admin()));
  if not found then raise exception 'Attempt not found'; end if;
  if v_attempt.status <> 'submitted' then raise exception 'Result is not available until submission'; end if;
  select * into v_result from public.results where attempt_id = p_attempt_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'question_id', q.id,
    'position', q.position,
    'prompt', q.prompt,
    'marks', q.marks,
    'negative_marks', q.negative_marks,
    'selected_option_id', a.selected_option_id,
    'correct_option_id', k.correct_option_id,
    'explanation', k.explanation,
    'earned_marks', case
      when a.selected_option_id is null then 0
      when a.selected_option_id = k.correct_option_id then q.marks
      else -q.negative_marks
    end,
    'options', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', o.id, 'label', o.label, 'body', o.body
      ) order by o.position), '[]'::jsonb)
      from public.question_options o where o.question_id = q.id
    )
  ) order by q.position), '[]'::jsonb)
  into v_questions
  from public.questions q
  left join public.answers a on a.question_id = q.id and a.attempt_id = p_attempt_id
  join public.question_keys k on k.question_id = q.id
  where q.paper_id = v_attempt.paper_id;

  return jsonb_build_object('attempt', to_jsonb(v_attempt), 'result', to_jsonb(v_result), 'questions', v_questions);
end;
$$;

create or replace function public.submit_expired_attempts()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_attempt record;
  v_count integer := 0;
begin
  for v_attempt in
    select id from public.attempts
    where status = 'in_progress' and expires_at <= now()
    for update skip locked
  loop
    perform public._submit_attempt(v_attempt.id, 'timeout');
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

create or replace function public.admin_save_exam(p_exam jsonb)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
begin
  if not (select public.is_admin()) then raise exception 'Administrator access required'; end if;
  if coalesce(p_exam ->> 'title', '') = '' or coalesce(p_exam ->> 'slug', '') = '' then
    raise exception 'Exam title and slug are required';
  end if;
  if p_exam ->> 'access_type' not in ('free', 'paid') then raise exception 'Invalid access type'; end if;

  if nullif(p_exam ->> 'id', '') is null then
    insert into public.exams (slug, title, description, access_type, duration_seconds, max_violations, is_published)
    values (
      p_exam ->> 'slug', p_exam ->> 'title', coalesce(p_exam ->> 'description', ''),
      p_exam ->> 'access_type', (p_exam ->> 'duration_seconds')::integer,
      coalesce((p_exam ->> 'max_violations')::integer, 5),
      coalesce((p_exam ->> 'is_published')::boolean, false)
    ) returning id into v_id;
  else
    v_id := (p_exam ->> 'id')::uuid;
    if exists (
      select 1 from public.papers p
      where p.exam_id = v_id
        and (select e.access_type from public.exams e where e.id = v_id)
          is distinct from p_exam ->> 'access_type'
    ) then
      raise exception 'Exam access type cannot change after papers have been created';
    end if;
    update public.exams set
      slug = p_exam ->> 'slug',
      title = p_exam ->> 'title',
      description = coalesce(p_exam ->> 'description', ''),
      access_type = p_exam ->> 'access_type',
      duration_seconds = (p_exam ->> 'duration_seconds')::integer,
      max_violations = coalesce((p_exam ->> 'max_violations')::integer, 5),
      is_published = coalesce((p_exam ->> 'is_published')::boolean, false)
    where id = v_id;
    if not found then raise exception 'Exam not found'; end if;
  end if;
  return v_id;
end;
$$;

create or replace function public.admin_save_paper(p_paper jsonb, p_questions jsonb)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_paper_id uuid;
  v_exam public.exams%rowtype;
  v_existing_paper_id uuid;
  v_question jsonb;
  v_option jsonb;
  v_question_id uuid;
  v_option_id uuid;
  v_correct_option_id uuid;
  v_position integer := 0;
  v_option_position integer;
  v_answer_index integer;
  v_question_count integer;
  v_price_minor integer;
  v_currency text;
  v_week_start date;
  v_starts_at timestamptz;
  v_ends_at timestamptz;
  v_is_published boolean;
begin
  if not (select public.is_admin()) then raise exception 'Administrator access required'; end if;
  if coalesce(jsonb_typeof(p_questions), '') <> 'array' then raise exception 'Questions must be a JSON array'; end if;
  select * into v_exam from public.exams where id = (p_paper ->> 'exam_id')::uuid for update;
  if not found then raise exception 'Exam not found'; end if;
  v_paper_id := nullif(p_paper ->> 'id', '')::uuid;
  v_week_start := nullif(p_paper ->> 'week_start', '')::date;
  v_starts_at := coalesce(nullif(p_paper ->> 'starts_at', '')::timestamptz, now());
  v_ends_at := nullif(p_paper ->> 'ends_at', '')::timestamptz;
  v_price_minor := coalesce(nullif(p_paper ->> 'price_minor', '')::integer, 0);
  v_currency := coalesce(nullif(p_paper ->> 'currency', ''), 'INR');
  v_is_published := coalesce((p_paper ->> 'is_published')::boolean, false);

  if v_paper_id is not null then
    select id into v_existing_paper_id from public.papers where id = v_paper_id for update;
    if not found then raise exception 'Paper not found'; end if;
    if exists (select 1 from public.attempts where paper_id = v_paper_id) then
      raise exception 'A paper with attempts cannot be edited';
    end if;
    if exists (select 1 from public.payments where paper_id = v_paper_id) then
      raise exception 'A paper with payment history cannot be edited';
    end if;
    update public.papers set
      exam_id = v_exam.id,
      title = p_paper ->> 'title',
      week_start = v_week_start,
      starts_at = v_starts_at,
      ends_at = v_ends_at,
      duration_seconds = nullif(p_paper ->> 'duration_seconds', '')::integer,
      price_minor = v_price_minor,
      currency = v_currency,
      is_published = v_is_published
    where id = v_paper_id;
    delete from public.questions where paper_id = v_paper_id;
  else
    insert into public.papers (
      exam_id, title, week_start, starts_at, ends_at, duration_seconds,
      price_minor, currency, is_published
    )
    values (
      v_exam.id, p_paper ->> 'title', v_week_start, v_starts_at, v_ends_at,
      nullif(p_paper ->> 'duration_seconds', '')::integer,
      v_price_minor, v_currency, v_is_published
    ) returning id into v_paper_id;
  end if;

  v_question_count := jsonb_array_length(p_questions);
  if v_exam.access_type = 'free' and v_price_minor <> 0 then
    raise exception 'Free papers cannot have a price';
  end if;
  if v_exam.access_type = 'paid' and (v_price_minor < 1 or v_price_minor >= 10000) then
    raise exception 'Pro paper prices must be between 1 and 9999 paise';
  end if;
  if v_currency <> 'INR' then
    raise exception 'Exam paper prices must be in INR';
  end if;
  if v_exam.access_type = 'paid' and v_is_published then
    if v_week_start is null then
      raise exception 'A published Pro paper requires a week start date';
    end if;
    if extract(isodow from v_week_start) <> 1 then
      raise exception 'A Pro paper week must start on Monday';
    end if;
    if v_ends_at is null then
      raise exception 'A published Pro paper requires an availability end time';
    end if;
    if v_starts_at < (v_week_start::timestamp at time zone 'Asia/Kolkata')
      or v_starts_at >= ((v_week_start + 7)::timestamp at time zone 'Asia/Kolkata')
      or v_ends_at > ((v_week_start + 7)::timestamp at time zone 'Asia/Kolkata') then
      raise exception 'A Pro paper must be available only within its Monday-to-Monday week';
    end if;
  end if;
  if v_exam.is_published and v_is_published then
    if v_exam.access_type = 'free' and v_question_count not in (10, 20) then
      raise exception 'Published free papers require exactly 10 or 20 questions';
    end if;
    if v_question_count = 0 then raise exception 'A published paper requires questions'; end if;
  end if;

  for v_question in select value from jsonb_array_elements(p_questions)
  loop
    v_position := v_position + 1;
    if coalesce(v_question ->> 'prompt', '') = ''
      or jsonb_typeof(v_question -> 'options') <> 'array'
      or jsonb_array_length(v_question -> 'options') < 2 then
      raise exception 'Question % needs a prompt and at least two options', v_position;
    end if;
    v_answer_index := coalesce((v_question ->> 'answer_index')::integer, -1);
    if v_answer_index < 0 or v_answer_index >= jsonb_array_length(v_question -> 'options') then
      raise exception 'Question % has an invalid answer_index', v_position;
    end if;

    insert into public.questions (paper_id, position, prompt, marks, negative_marks)
    values (
      v_paper_id, v_position, v_question ->> 'prompt',
      coalesce(nullif(v_question ->> 'marks', '')::numeric, 1),
      coalesce(nullif(v_question ->> 'negative_marks', '')::numeric, 0)
    ) returning id into v_question_id;

    v_option_position := 0;
    for v_option in select value from jsonb_array_elements(v_question -> 'options')
    loop
      v_option_position := v_option_position + 1;
      insert into public.question_options (question_id, position, label, body)
      values (
        v_question_id, v_option_position,
        coalesce(nullif(v_option ->> 'label', ''), chr(64 + v_option_position)),
        v_option ->> 'text'
      ) returning id into v_option_id;
      if v_option_position - 1 = v_answer_index then v_correct_option_id := v_option_id; end if;
    end loop;

    insert into public.question_keys (question_id, correct_option_id, explanation)
    values (v_question_id, v_correct_option_id, coalesce(v_question ->> 'explanation', ''));
  end loop;
  update public.papers set question_count = v_position where id = v_paper_id;
  return v_paper_id;
end;
$$;

create or replace function public.admin_delete_exam(p_exam_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not (select public.is_admin()) then raise exception 'Administrator access required'; end if;
  if exists (
    select 1 from public.papers p
    where p.exam_id = p_exam_id
      and (
        exists (select 1 from public.attempts a where a.paper_id = p.id)
        or exists (select 1 from public.payments py where py.paper_id = p.id)
      )
  ) then raise exception 'Exam has payment or attempt history and cannot be deleted'; end if;
  delete from public.exams where id = p_exam_id;
  if not found then raise exception 'Exam not found'; end if;
end;
$$;

create or replace function public.admin_get_paper(p_paper_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_paper public.papers%rowtype;
  v_questions jsonb;
begin
  if not (select public.is_admin()) then raise exception 'Administrator access required'; end if;
  select * into v_paper from public.papers where id = p_paper_id;
  if not found then raise exception 'Paper not found'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'prompt', q.prompt,
    'marks', q.marks,
    'negative_marks', q.negative_marks,
    'explanation', k.explanation,
    'answer_index', (
      select o.position - 1 from public.question_options o
      where o.id = k.correct_option_id
    ),
    'options', (
      select jsonb_agg(jsonb_build_object('label', o.label, 'text', o.body) order by o.position)
      from public.question_options o where o.question_id = q.id
    )
  ) order by q.position), '[]'::jsonb)
  into v_questions
  from public.questions q
  join public.question_keys k on k.question_id = q.id
  where q.paper_id = p_paper_id;

  return jsonb_build_object(
    'id', v_paper.id, 'exam_id', v_paper.exam_id, 'title', v_paper.title,
    'week_start', v_paper.week_start, 'starts_at', v_paper.starts_at,
    'ends_at', v_paper.ends_at, 'duration_seconds', v_paper.duration_seconds,
    'price_minor', v_paper.price_minor, 'currency', v_paper.currency,
    'is_published', v_paper.is_published, 'questions', v_questions
  );
end;
$$;

create or replace function public.admin_list_students()
returns table (id uuid, email text, full_name text, created_at timestamptz)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not (select public.is_admin()) then raise exception 'Administrator access required'; end if;
  return query select p.id, p.email, p.full_name, p.created_at
  from public.profiles p where p.role = 'student' order by p.created_at desc;
end;
$$;

create or replace function public.admin_list_payments()
returns table (
  id uuid, user_id uuid, email text, paper_id uuid, paper_title text,
  amount_minor integer, currency text, status text, provider_order_id text,
  provider_payment_id text, created_at timestamptz, verified_at timestamptz
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not (select public.is_admin()) then raise exception 'Administrator access required'; end if;
  return query
  select py.id, py.user_id, pr.email, py.paper_id, pa.title,
    py.amount_minor, py.currency, py.status, py.provider_order_id,
    py.provider_payment_id, py.created_at, py.verified_at
  from public.payments py
  join public.profiles pr on pr.id = py.user_id
  join public.papers pa on pa.id = py.paper_id
  order by py.created_at desc;
end;
$$;

create or replace function public.admin_exam_analytics()
returns table (
  paper_id uuid, paper_title text, exam_title text,
  attempts_count bigint, average_percentage numeric, average_accuracy numeric
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not (select public.is_admin()) then raise exception 'Administrator access required'; end if;
  return query
  select pa.id, pa.title, e.title, count(r.attempt_id),
    round(avg(r.percentage), 2), round(avg(r.accuracy), 2)
  from public.papers pa
  join public.exams e on e.id = pa.exam_id
  left join public.attempts a on a.paper_id = pa.id and a.status = 'submitted'
  left join public.results r on r.attempt_id = a.id
  group by pa.id, pa.title, e.title
  order by pa.created_at desc;
end;
$$;

create or replace function public.admin_exam_results()
returns table (
  attempt_id uuid, student_email text, student_name text,
  paper_title text, submitted_at timestamptz, score numeric,
  maximum_score numeric, percentage numeric, accuracy numeric
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not (select public.is_admin()) then raise exception 'Administrator access required'; end if;
  return query
  select r.attempt_id, pr.email, pr.full_name, pa.title, a.submitted_at,
    r.score, r.maximum_score, r.percentage, r.accuracy
  from public.results r
  join public.attempts a on a.id = r.attempt_id
  join public.profiles pr on pr.id = a.user_id
  join public.papers pa on pa.id = a.paper_id
  order by a.submitted_at desc;
end;
$$;

revoke all on function public.start_exam(uuid),
  public.save_answer(uuid, uuid, uuid),
  public.toggle_review(uuid, uuid),
  public.submit_attempt(uuid, text),
  public.record_exam_warning(uuid, text),
  public.get_attempt_result(uuid),
  public.submit_expired_attempts(),
  public.admin_save_exam(jsonb),
  public.admin_save_paper(jsonb, jsonb),
  public.admin_delete_exam(uuid),
  public.admin_get_paper(uuid),
  public.admin_list_students(),
  public.admin_list_payments(),
  public.admin_exam_analytics(),
  public.admin_exam_results()
from public, anon, authenticated;

grant execute on function public.start_exam(uuid),
  public.save_answer(uuid, uuid, uuid),
  public.toggle_review(uuid, uuid),
  public.submit_attempt(uuid, text),
  public.record_exam_warning(uuid, text),
  public.get_attempt_result(uuid)
to authenticated;

grant execute on function public.admin_save_exam(jsonb),
  public.admin_save_paper(jsonb, jsonb),
  public.admin_delete_exam(uuid),
  public.admin_get_paper(uuid),
  public.admin_list_students(),
  public.admin_list_payments(),
  public.admin_exam_analytics(),
  public.admin_exam_results()
to authenticated;

select cron.schedule(
  'submit-expired-exam-attempts',
  '* * * * *',
  'select public.submit_expired_attempts();'
);
