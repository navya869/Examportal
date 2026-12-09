do $$
declare
  v_exam_slug text;
  v_paper_number integer;
  v_variant integer;
  v_exponent integer;
  v_hour integer;
  v_question_id uuid;
begin
  foreach v_exam_slug in array array['jee-main-foundations', 'jee-main-pro']
  loop
    for v_paper_number in 1..10
    loop
      v_variant := v_paper_number - 1
        + case when v_exam_slug = 'jee-main-pro' then 10 else 0 end;
      v_exponent := 1 + v_variant % 12;
      v_question_id := md5(
        'exam-portal-expanded-question:' || v_exam_slug || ':' || v_paper_number || ':19'
      )::uuid;

      update public.questions
      set prompt = format(
        'In an idealized strong-acid calculation that ignores water autoionization, [H+] = 10^-%s mol/L. What pH does the approximation give?',
        v_exponent
      )
      where id = v_question_id;

      update public.question_keys
      set explanation = 'For the stated idealized calculation, pH = -log10[H+].'
      where question_id = v_question_id;
    end loop;
  end loop;

  foreach v_exam_slug in array array['logical-reasoning-starter', 'logical-reasoning-pro']
  loop
    for v_paper_number in 1..10
    loop
      v_variant := v_paper_number - 1 + 14
        + case when v_exam_slug = 'logical-reasoning-pro' then 10 else 0 end;
      v_hour := 1 + v_variant;
      v_question_id := md5(
        'exam-portal-expanded-question:' || v_exam_slug || ':' || v_paper_number || ':16'
      )::uuid;

      update public.questions
      set prompt = format(
        'After %s hours from 12:00, what is the smaller angle between the analog clock hands?',
        v_hour
      )
      where id = v_question_id;

      update public.question_keys
      set explanation = 'The hour hand advances 30 degrees per hour and repeats every 12 hours; choose the smaller angle.'
      where question_id = v_question_id;
    end loop;
  end loop;
end;
$$;
