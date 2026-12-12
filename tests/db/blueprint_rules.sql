-- 0057: 기관별 견적 설계도 추가 규칙 (cro_blueprint_rules)
do $$
declare
  o uuid := pg_temp.t_org('설계도 기관 0057');
  r uuid;
begin
  perform pg_temp.t_eq(public.danchu_schema_version() >= 57, true, '판 57 이상');

  insert into public.cro_blueprint_rules (org_id, cond, actions)
  values (o, '{"match":"반복투여","minWeeks":4}'::jsonb, '[{"type":"eval","name":"TK 병행"}]'::jsonb)
  returning id into r;
  perform pg_temp.t_eq((select status from public.cro_blueprint_rules where id = r), 'draft', '새 규칙은 초안');
  perform pg_temp.t_eq((select mode from public.cro_blueprint_rules where id = r), 'suggest', '기본 방식은 제안');
  perform pg_temp.t_eq((select origin from public.cro_blueprint_rules where id = r), 'manual', '기본 출처는 직접');

  begin
    insert into public.cro_blueprint_rules (org_id, cond, actions, status) values (o, '{"match":"x"}', '[{"type":"eval","name":"a"}]', 'yes');
    raise exception 'ASSERT 실패: 모르는 상태';
  exception when check_violation then null;
  end;
  begin
    insert into public.cro_blueprint_rules (org_id, cond, actions, mode) values (o, '{"match":"x"}', '[{"type":"eval","name":"a"}]', 'always');
    raise exception 'ASSERT 실패: 모르는 방식';
  exception when check_violation then null;
  end;
  begin
    insert into public.cro_blueprint_rules (org_id, cond, actions) values (o, '[]', '[{"type":"eval","name":"a"}]');
    raise exception 'ASSERT 실패: 조건이 배열';
  exception when check_violation then null;
  end;
  begin
    insert into public.cro_blueprint_rules (org_id, cond, actions) values (o, '{"match":"x"}', '[]');
    raise exception 'ASSERT 실패: 하는 일 없음';
  exception when check_violation then null;
  end;
  begin
    insert into public.cro_blueprint_rules (org_id, cond, actions)
    values (o, '{"match":"x"}', '[{"type":"eval","name":"1"},{"type":"eval","name":"2"},{"type":"eval","name":"3"},{"type":"eval","name":"4"},{"type":"eval","name":"5"},{"type":"eval","name":"6"}]');
    raise exception 'ASSERT 실패: 하는 일 6개';
  exception when check_violation then null;
  end;
  begin
    insert into public.cro_blueprint_rules (org_id, cond, actions, note) values (o, '{"match":"x"}', '[{"type":"eval","name":"a"}]', repeat('가', 301));
    raise exception 'ASSERT 실패: 메모 301자';
  exception when check_violation then null;
  end;
  begin
    insert into public.cro_blueprint_rules (org_id, cond, actions, evidence) values (o, '{"match":"x"}', '[{"type":"eval","name":"a"}]', '"4/5"');
    raise exception 'ASSERT 실패: 근거가 객체가 아님';
  exception when check_violation then null;
  end;

  perform pg_temp.t_assert(not has_table_privilege('anon', 'public.cro_blueprint_rules', 'select'), 'anon 읽기 막힘');
  perform pg_temp.t_assert(not has_table_privilege('authenticated', 'public.cro_blueprint_rules', 'select'), 'authenticated 읽기 막힘');
  perform pg_temp.t_assert(not has_table_privilege('authenticated', 'public.cro_blueprint_rules', 'insert'), 'authenticated 쓰기 막힘');
  perform pg_temp.t_assert((select relrowsecurity from pg_class where oid = 'public.cro_blueprint_rules'::regclass), 'RLS 켜짐');

  delete from public.cro_orgs where id = o;
  perform pg_temp.t_eq((select count(*)::int from public.cro_blueprint_rules where id = r), 0, '기관을 지우면 규칙도 지워진다');
end $$;
