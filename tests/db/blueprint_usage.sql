-- 0059: 견적 설계도 규칙의 "그대로 두기" (cro_blueprint_rules.usage_ack)
do $$
declare
  o uuid := pg_temp.t_org('설계도 기관 0059');
  r uuid;
begin
  perform pg_temp.t_eq(public.danchu_schema_version() >= 59, true, '판 59 이상');

  insert into public.cro_blueprint_rules (org_id, cond, actions)
  values (o, '{"match":"반복투여"}'::jsonb, '[{"type":"eval","name":"TK 병행"}]'::jsonb)
  returning id into r;
  perform pg_temp.t_eq((select usage_ack is null from public.cro_blueprint_rules where id = r), true, '새 규칙은 그대로 두기 없음');

  update public.cro_blueprint_rules set usage_ack = '{"seen":7}'::jsonb where id = r;
  perform pg_temp.t_eq((select (usage_ack->>'seen')::int from public.cro_blueprint_rules where id = r), 7, '그대로 두기 저장');

  begin
    update public.cro_blueprint_rules set usage_ack = '[7]'::jsonb where id = r;
    raise exception 'ASSERT 실패: 배열은 받지 않음';
  exception when check_violation then null;
  end;
end $$;
