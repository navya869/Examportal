do $$
declare
  v_seed record;
  v_question jsonb;
  v_option jsonb;
  v_exam_id uuid;
  v_paper_id uuid;
  v_question_id uuid;
  v_option_id uuid;
  v_correct_option_id uuid;
  v_question_position integer;
  v_option_position integer;
  v_correct_position integer;
begin
  for v_seed in
    select *
    from (values
      (
        'jee-main-foundations',
        'JEE Main Foundations',
        'An original free practice set covering core mathematics, physics and chemistry concepts.',
        'JEE Main Foundations - Practice Paper 01',
        3600,
        $jee_questions$[
          {"prompt":"What is the sum of the roots of x^2 - 5x + 6 = 0?","options":["2","3","4","5"],"answer_index":3,"explanation":"For ax^2 + bx + c = 0, the sum of roots is -b/a. Here it is 5."},
          {"prompt":"If f(x) = x^3 - 3x, what is f'(2)?","options":["6","9","12","15"],"answer_index":1,"explanation":"f'(x) = 3x^2 - 3, so f'(2) = 12 - 3 = 9."},
          {"prompt":"Evaluate the integral of 2x from x = 0 to x = 2.","options":["2","3","4","5"],"answer_index":2,"explanation":"An antiderivative is x^2. Evaluating from 0 to 2 gives 4."},
          {"prompt":"What is the slope of the line through (1, 2) and (3, 6)?","options":["1","2","3","4"],"answer_index":1,"explanation":"The slope is (6 - 2) / (3 - 1) = 2."},
          {"prompt":"For an acute angle theta, if sin(theta) = 3/5, what is cos(theta)?","options":["2/5","3/4","4/5","5/4"],"answer_index":2,"explanation":"Using sin^2(theta) + cos^2(theta) = 1 gives cos(theta) = 4/5; it is positive for an acute angle."},
          {"prompt":"A 2 kg object accelerates at 3 m/s^2. What net force acts on it?","options":["1.5 N","5 N","6 N","9 N"],"answer_index":2,"explanation":"Newton's second law gives F = ma = 2 x 3 = 6 N."},
          {"prompt":"What is the SI unit of electric current?","options":["Coulomb","Ampere","Volt","Ohm"],"answer_index":1,"explanation":"Electric current is measured in amperes (A) in the SI system."},
          {"prompt":"At 25 degrees C, what is the pH of a neutral aqueous solution?","options":["0","5","7","14"],"answer_index":2,"explanation":"At 25 degrees C, a neutral aqueous solution has pH 7."},
          {"prompt":"What is the usual oxidation state of oxygen in most compounds?","options":["-2","-1","+1","+2"],"answer_index":0,"explanation":"Oxygen usually has oxidation state -2, with known exceptions such as peroxides."},
          {"prompt":"How many moles are present in 18 g of water? (Molar mass = 18 g/mol)","options":["0.5 mol","1 mol","1.5 mol","2 mol"],"answer_index":1,"explanation":"Amount in moles = mass / molar mass = 18 / 18 = 1 mol."}
        ]$jee_questions$::jsonb
      ),
      (
        'quantitative-aptitude-starter',
        'Quantitative Aptitude Starter',
        'An original free practice set covering arithmetic, ratios, averages, percentages and number patterns.',
        'Quantitative Aptitude - Practice Paper 01',
        2700,
        $quant_questions$[
          {"prompt":"What is 25% of 240?","options":["40","50","60","80"],"answer_index":2,"explanation":"25% is one quarter, and 240 / 4 = 60."},
          {"prompt":"A total of 64 is divided in the ratio 3:5. What is the smaller share?","options":["18","24","32","40"],"answer_index":1,"explanation":"There are 8 equal parts. Each is 64 / 8 = 8, so the smaller share is 3 x 8 = 24."},
          {"prompt":"What is the average of 8, 12, 16 and 20?","options":["12","14","15","16"],"answer_index":1,"explanation":"The sum is 56; dividing by 4 gives an average of 14."},
          {"prompt":"What simple interest is earned on Rs 1,000 at 5% per year for 2 years?","options":["Rs 50","Rs 100","Rs 150","Rs 200"],"answer_index":1,"explanation":"Simple interest = principal x rate x time / 100 = 1,000 x 5 x 2 / 100 = Rs 100."},
          {"prompt":"A vehicle travels at 60 km/h for 2.5 hours. How far does it travel?","options":["120 km","135 km","150 km","180 km"],"answer_index":2,"explanation":"Distance = speed x time = 60 x 2.5 = 150 km."},
          {"prompt":"What is two-thirds of 90?","options":["30","45","60","75"],"answer_index":2,"explanation":"90 x 2/3 = 60."},
          {"prompt":"What is the next number in the sequence 4, 9, 16, 25, ...?","options":["30","32","36","40"],"answer_index":2,"explanation":"These are consecutive squares 2^2, 3^2, 4^2 and 5^2. The next is 6^2 = 36."},
          {"prompt":"15 workers finish a job in 12 days. At the same rate, how many days would 10 workers take?","options":["8","15","18","20"],"answer_index":2,"explanation":"The work is 15 x 12 = 180 worker-days. At 10 workers, it takes 180 / 10 = 18 days."},
          {"prompt":"An item priced at Rs 800 is discounted by 10%. What is its sale price?","options":["Rs 700","Rs 720","Rs 740","Rs 780"],"answer_index":1,"explanation":"The discount is Rs 80, so the sale price is Rs 800 - Rs 80 = Rs 720."},
          {"prompt":"Solve 5x - 7 = 18.","options":["3","4","5","6"],"answer_index":2,"explanation":"Adding 7 gives 5x = 25, so x = 5."}
        ]$quant_questions$::jsonb
      ),
      (
        'logical-reasoning-starter',
        'Logical Reasoning Starter',
        'An original free practice set covering sequences, deductions, coding and spatial reasoning.',
        'Logical Reasoning - Practice Paper 01',
        2700,
        $reasoning_questions$[
          {"prompt":"What number comes next: 2, 6, 12, 20, 30, ...?","options":["36","40","42","44"],"answer_index":2,"explanation":"The differences are 4, 6, 8 and 10; the next difference is 12, giving 42."},
          {"prompt":"All roses are flowers. Which statement must be true?","options":["All flowers are roses","All roses are flowers","No roses are flowers","Some roses are not flowers"],"answer_index":1,"explanation":"This repeats the given universal statement; the other options either reverse or contradict it."},
          {"prompt":"What letter comes next: A, C, F, J, O, ...?","options":["S","T","U","V"],"answer_index":2,"explanation":"The letter steps increase by 1 each time: +2, +3, +4, +5; the next is +6, giving U."},
          {"prompt":"A is B's brother. B is C's sister. How is A related to C?","options":["Brother","Sister","Father","Cannot be determined"],"answer_index":0,"explanation":"A is identified as a brother, and B and C are siblings, so A is C's brother."},
          {"prompt":"If today is Wednesday, what day will it be 10 days from today?","options":["Friday","Saturday","Sunday","Monday"],"answer_index":1,"explanation":"Ten days is one week plus three days. Wednesday plus three days is Saturday."},
          {"prompt":"Which item does not belong with the others: square, triangle, circle, cube?","options":["Square","Triangle","Circle","Cube"],"answer_index":3,"explanation":"A cube is three-dimensional; the other shapes are two-dimensional."},
          {"prompt":"If CAT is coded as DBU by moving each letter forward one place, how is DOG coded?","options":["EPH","EOG","FPH","DNG"],"answer_index":0,"explanation":"Move each letter forward one: D to E, O to P, and G to H."},
          {"prompt":"A person faces north, turns right, turns right again, then turns left. Which direction are they facing?","options":["North","East","South","West"],"answer_index":1,"explanation":"North to east, then south, then east."},
          {"prompt":"P is before Q, and Q is before R in a queue. Which must be true?","options":["R is before P","P is before R","Q is before P","R is before Q"],"answer_index":1,"explanation":"The order P before Q before R means P must also be before R."},
          {"prompt":"All pens are tools. No tools are edible. Which conclusion follows?","options":["Some pens are edible","No pens are edible","All edible things are pens","No tools are pens"],"answer_index":1,"explanation":"Since every pen is a tool and no tool is edible, no pen can be edible."}
        ]$reasoning_questions$::jsonb
      )
    ) as seeds(slug, exam_title, exam_description, paper_title, duration_seconds, questions)
  loop
    insert into public.exams (
      slug, title, description, access_type, duration_seconds, max_violations, is_published
    )
    values (
      v_seed.slug, v_seed.exam_title, v_seed.exam_description, 'free', v_seed.duration_seconds, 5, true
    )
    on conflict (slug) do update set
      title = excluded.title,
      description = excluded.description,
      access_type = excluded.access_type,
      duration_seconds = excluded.duration_seconds,
      is_published = excluded.is_published
    returning id into v_exam_id;

    v_paper_id := md5('exam-portal-starter-paper:' || v_seed.slug)::uuid;
    insert into public.papers (
      id, exam_id, title, starts_at, duration_seconds, question_count,
      price_minor, currency, is_published
    )
    values (
      v_paper_id, v_exam_id, v_seed.paper_title, now(), v_seed.duration_seconds,
      10, 0, 'INR', true
    )
    on conflict (id) do nothing;

    v_question_position := 0;
    for v_question in select value from jsonb_array_elements(v_seed.questions)
    loop
      v_question_position := v_question_position + 1;
      v_question_id := md5(
        'exam-portal-starter-question:' || v_seed.slug || ':' || v_question_position
      )::uuid;

      insert into public.questions (id, paper_id, position, prompt, marks, negative_marks)
      values (v_question_id, v_paper_id, v_question_position, v_question ->> 'prompt', 1, 0)
      on conflict (id) do nothing;

      v_correct_position := (v_question ->> 'answer_index')::integer + 1;
      v_correct_option_id := null;
      for v_option, v_option_position in
        select value, ordinality::integer
        from jsonb_array_elements(v_question -> 'options') with ordinality
      loop
        v_option_id := md5(
          'exam-portal-starter-option:' || v_seed.slug || ':' ||
          v_question_position || ':' || v_option_position
        )::uuid;

        insert into public.question_options (id, question_id, position, label, body)
        values (
          v_option_id,
          v_question_id,
          v_option_position,
          chr(64 + v_option_position),
          v_option #>> '{}'
        )
        on conflict (id) do nothing;

        if v_option_position = v_correct_position then
          v_correct_option_id := v_option_id;
        end if;
      end loop;

      insert into public.question_keys (question_id, correct_option_id, explanation)
      values (v_question_id, v_correct_option_id, v_question ->> 'explanation')
      on conflict (question_id) do nothing;
    end loop;

    update public.papers
    set question_count = (
      select count(*)::integer from public.questions where paper_id = v_paper_id
    )
    where id = v_paper_id;
  end loop;
end;
$$;
