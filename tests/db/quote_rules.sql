-- 0055: 견적서 계산 규칙 (cro_quote_style.rules) · 비GLP 표준가 (cro_catalog.std_price_nonglp)
do $$
declare
  o uuid := pg_temp.t_org('계산 규칙 기관 0055');
begin
  perform pg_temp.t_eq(public.danchu_schema_version() >= 55, true, '판 55 이상');
  insert into public.cro_quote_style (org_id) values (o);
  perform pg_temp.t_eq((select rules from public.cro_quote_style where org_id = o), '{}'::jsonb, '규칙은 빈 객체로 시작 (규칙 없음)');
  update public.cro_quote_style set rules = '{"nonGlp":{"method":"rate","pct":10}}'::jsonb where org_id = o;
  perform pg_temp.t_eq((select rules->'nonGlp'->>'method' from public.cro_quote_style where org_id = o), 'rate', '규칙 저장');
  begin
    update public.cro_quote_style set rules = '[]'::jsonb where org_id = o;
    raise exception 'ASSERT 실패: 규칙이 배열';
  exception when check_violation then null;
  end;
  perform pg_temp.t_assert(exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'cro_catalog' and column_name = 'std_price_nonglp'), '비GLP 표준가 칸');
  perform pg_temp.t_assert(exists (select 1 from pg_constraint where conname = 'cro_catalog_std_price_nonglp_check'), '비GLP 표준가는 0 이상');
end $$;
