-- 단추(Danchu) 59차: 견적 설계도 규칙의 "그대로 두기" (2026-12-12)
-- 0058 실행 후 적용. 두 번 실행해도 안전합니다.
--
-- cro_blueprint_rules.usage_ack: 기관이 "끌까요?"에 "그대로 두기"를 누를 때 센 맞는 견적 수 { "seen": n }.
--   맞는 견적이 5건 더 쌓일 때까지 다시 묻지 않는다 (lib/quote-records ruleUsage). 규칙을 고치거나 켜고 끄면 비운다.
--   견적서를 보낼 때 다시 세는 일과 "쓰였는지" 세기는 저장 없이 그때그때 센다.
--
-- 되돌리기(앞으로 가는 새 마이그레이션으로): alter table cro_blueprint_rules drop column usage_ack, 스키마 판을 58 로.

do $$ begin
  if public.danchu_schema_version() < 58 then
    raise exception '0058_quote_records.sql 을 먼저 적용해 주세요';
  end if;
end $$;

alter table public.cro_blueprint_rules add column if not exists usage_ack jsonb;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'cro_blueprint_rules_usage_ack_chk') then
    alter table public.cro_blueprint_rules add constraint cro_blueprint_rules_usage_ack_chk
      check (usage_ack is null or (jsonb_typeof(usage_ack) = 'object' and pg_column_size(usage_ack) <= 256));
  end if;
end $$;

comment on column public.cro_blueprint_rules.usage_ack is '"그대로 두기"를 누를 때 센 맞는 견적 수 { seen } (0059). 맞는 견적이 5건 더 쌓일 때까지 끌지 다시 묻지 않는다';

create or replace function public.danchu_schema_version()
returns int
language sql
immutable
as $$ select 59 $$;
comment on function public.danchu_schema_version() is
  '마지막으로 적용한 마이그레이션 번호 (0059). 앱(lib/schema-version.ts REQUIRED_SCHEMA_VERSION)과 npm run check:schema 가 확인한다. 다음 마이그레이션이 새 번호로 바꾼다';
revoke execute on function public.danchu_schema_version() from public, anon, authenticated;
grant execute on function public.danchu_schema_version() to service_role;
