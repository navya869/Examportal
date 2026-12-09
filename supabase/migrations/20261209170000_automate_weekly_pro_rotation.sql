create or replace function public.publish_weekly_paid_papers()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_week_start date := date_trunc('week', now() at time zone 'Asia/Kolkata')::date;
  v_starts_at timestamptz;
  v_ends_at timestamptz;
  v_exam record;
  v_question record;
  v_option record;
  v_source_count integer;
  v_price_minor integer;
  v_paper_id uuid;
  v_question_id uuid;
  v_option_id uuid;
  v_correct_option_id uuid;
  v_position integer;
  v_created integer := 0;
begin
  v_starts_at := v_week_start::timestamp at time zone 'Asia/Kolkata';
  v_ends_at := (v_week_start + 7)::timestamp at time zone 'Asia/Kolkata';

  for v_exam in
    select id, title, duration_seconds
    from public.exams
    where access_type = 'paid' and is_published
    order by id
  loop
    if exists (
      select 1 from public.papers
      where exam_id = v_exam.id and week_start = v_week_start
    ) then
      continue;
    end if;

    select count(*)::integer into v_source_count
    from (
      select distinct q.prompt
      from public.questions q
      join public.papers p on p.id = q.paper_id
      join public.question_keys k on k.question_id = q.id
      where p.exam_id = v_exam.id
    ) question_bank;

    if v_source_count < 20 then
      raise warning 'Skipping weekly paper for exam %: only % unique answer-keyed questions are available',
        v_exam.id, v_source_count;
      continue;
    end if;

    select price_minor into v_price_minor
    from public.papers
    where exam_id = v_exam.id
    order by week_start desc nulls last, created_at desc
    limit 1;
    v_price_minor := coalesce(v_price_minor, 9900);

    v_paper_id := null;
    insert into public.papers (
      exam_id, title, week_start, starts_at, ends_at, duration_seconds,
      question_count, price_minor, currency, is_published
    )
    values (
      v_exam.id,
      v_exam.title || ' — Weekly Paper ' || to_char(v_week_start, 'YYYY-MM-DD'),
      v_week_start, v_starts_at, v_ends_at, v_exam.duration_seconds, 20, v_price_minor, 'INR', true
    )
    on conflict (exam_id, week_start) do nothing
    returning id into v_paper_id;

    if v_paper_id is null then
      continue;
    end if;

    v_position := 0;
    for v_question in
      select bank.*
      from (
        select distinct on (q.prompt)
          q.id as source_question_id,
          q.prompt,
          q.marks,
          q.negative_marks,
          k.correct_option_id as source_correct_option_id,
          k.explanation
        from public.questions q
        join public.papers p on p.id = q.paper_id
        join public.question_keys k on k.question_id = q.id
        where p.exam_id = v_exam.id
        order by q.prompt, p.week_start asc nulls last, q.position
      ) bank
      order by random()
      limit 20
    loop
      v_position := v_position + 1;
      insert into public.questions (paper_id, position, prompt, marks, negative_marks)
      values (v_paper_id, v_position, v_question.prompt, v_question.marks, v_question.negative_marks)
      returning id into v_question_id;

      v_correct_option_id := null;
      for v_option in
        select id, position, label, body
        from public.question_options
        where question_id = v_question.source_question_id
        order by position
      loop
        insert into public.question_options (question_id, position, label, body)
        values (v_question_id, v_option.position, v_option.label, v_option.body)
        returning id into v_option_id;

        if v_option.id = v_question.source_correct_option_id then
          v_correct_option_id := v_option_id;
        end if;
      end loop;

      if v_correct_option_id is null then
        raise exception 'Source question % has no valid correct option', v_question.source_question_id;
      end if;

      insert into public.question_keys (question_id, correct_option_id, explanation)
      values (v_question_id, v_correct_option_id, v_question.explanation);
    end loop;

    if v_position <> 20 then
      raise exception 'Weekly paper for exam % received % questions instead of 20', v_exam.id, v_position;
    end if;
    v_created := v_created + 1;
  end loop;

  return v_created;
end;
$$;

revoke all on function public.publish_weekly_paid_papers() from public, anon, authenticated;

do $$
declare
  v_job_id bigint;
begin
  for v_job_id in
    select jobid from cron.job where jobname = 'exam-portal-weekly-pro-papers'
  loop
    perform cron.unschedule(v_job_id);
  end loop;

  perform cron.schedule(
    'exam-portal-weekly-pro-papers',
    '30 18 * * *',
    'select public.publish_weekly_paid_papers();'
  );
end;
$$;
