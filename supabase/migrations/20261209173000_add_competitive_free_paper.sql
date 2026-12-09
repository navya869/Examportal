do $$
declare
  v_exam_id uuid;
  v_paper_id uuid;
  v_question record;
  v_option record;
  v_question_id uuid;
  v_option_id uuid;
  v_correct_option_id uuid;
  v_position integer := 0;
begin
  insert into public.exams (
    slug, title, description, access_type, duration_seconds, max_violations, is_published
  )
  values (
    'competitive-exam-starter',
    'Competitive Exams Starter',
    'A free practice paper for common competitive examination topics.',
    'free', 2700, 5, true
  )
  on conflict (slug) do update set
    title = excluded.title,
    description = excluded.description,
    access_type = excluded.access_type,
    duration_seconds = excluded.duration_seconds,
    is_published = excluded.is_published
  returning id into v_exam_id;

  v_paper_id := md5('exam-portal-competitive-free-paper')::uuid;
  insert into public.papers (
    id, exam_id, title, starts_at, duration_seconds, question_count,
    price_minor, currency, is_published
  )
  values (
    v_paper_id, v_exam_id, 'Competitive Exams - Free Practice Paper 01',
    now(), 2700, 10, 0, 'INR', true
  )
  on conflict (id) do nothing;

  for v_question in
    select source.*
    from (
      select distinct on (q.prompt)
        q.id,
        q.prompt,
        q.marks,
        q.negative_marks,
        k.correct_option_id,
        k.explanation
      from public.questions q
      join public.papers p on p.id = q.paper_id
      join public.exams e on e.id = p.exam_id
      join public.question_keys k on k.question_id = q.id
      where e.slug = 'competitive-exam-pro'
        and p.is_published
      order by q.prompt, p.week_start nulls last, q.position
    ) source
    order by source.prompt
    limit 10
  loop
    v_position := v_position + 1;
    v_question_id := md5('exam-portal-competitive-free-question:' || v_position)::uuid;
    insert into public.questions (id, paper_id, position, prompt, marks, negative_marks)
    values (v_question_id, v_paper_id, v_position, v_question.prompt, v_question.marks, v_question.negative_marks)
    on conflict (id) do nothing;

    v_correct_option_id := null;
    for v_option in
      select id, position, label, body
      from public.question_options
      where question_id = v_question.id
      order by position
    loop
      v_option_id := md5(
        'exam-portal-competitive-free-option:' || v_position || ':' || v_option.position
      )::uuid;
      insert into public.question_options (id, question_id, position, label, body)
      values (v_option_id, v_question_id, v_option.position, v_option.label, v_option.body)
      on conflict (id) do nothing;

      if v_option.id = v_question.correct_option_id then
        v_correct_option_id := v_option_id;
      end if;
    end loop;

    if v_correct_option_id is null then
      raise exception 'Competitive source question % has no valid correct option', v_question.id;
    end if;

    insert into public.question_keys (question_id, correct_option_id, explanation)
    values (v_question_id, v_correct_option_id, v_question.explanation)
    on conflict (question_id) do nothing;
  end loop;

  if v_position <> 10 then
    raise exception 'Expected 10 competitive source questions, found %', v_position;
  end if;

  update public.papers
  set question_count = (select count(*)::integer from public.questions where paper_id = v_paper_id)
  where id = v_paper_id;
end;
$$;
