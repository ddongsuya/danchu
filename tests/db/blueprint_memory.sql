-- 0060: 기관 전용 AI 기억 스위치 (cro_quote_style.memory_on)
do $$
declare
  o uuid := pg_temp.t_org('기억 기관 0060');
begin
  perform pg_temp.t_eq(public.danchu_schema_version() >= 60, true, '판 60 이상');

  insert into public.cro_quote_style (org_id) values (o);
  perform pg_temp.t_eq((select memory_on from public.cro_quote_style where org_id = o), true, '처음에는 켜짐');

  update public.cro_quote_style set memory_on = false where org_id = o;
  perform pg_temp.t_eq((select memory_on from public.cro_quote_style where org_id = o), false, '끄기 저장');

  begin
    update public.cro_quote_style set memory_on = null where org_id = o;
    raise exception 'ASSERT 실패: 비울 수 없음';
  exception when not_null_violation then null;
  end;
end $$;
