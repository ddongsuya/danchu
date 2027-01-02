-- 단추(Danchu) 55차: 견적서 계산 규칙 (2026-12-11)
-- 0054 실행 후 적용. 두 번 실행해도 안전합니다.
--
-- 1) cro_quote_style.rules: 기관의 견적서 계산 규칙 (lib/quote-rules.ts QuoteRules).
--    비GLP 전환 방식(정률·항목 차감·별도 가격) · 갈래별 조정률 · 할인 한도 · 절사.
--    비어 있으면({}) 규칙 없음이라 견적서 금액은 이전과 같다.
--    견적서는 만들 때의 규칙을 data.rules 에 사본으로 담는다. 여기를 바꿔도 이미 만든 견적서 금액은 바뀌지 않는다.
-- 2) cro_catalog.std_price_nonglp: 비GLP 표준가 (원, VAT 별도). 계산 규칙이 "별도 가격"일 때만 쓴다. 비우면 계산하지 않는다.
--
-- 되돌리기(앞으로 가는 새 마이그레이션으로): 두 칸을 drop column, 스키마 판을 54 로.

do $$ begin
  if public.danchu_schema_version() < 54 then
    raise exception '0054_wireframe_v7_rest.sql 을 먼저 적용해 주세요';
  end if;
end $$;

alter table public.cro_quote_style
  add column if not exists rules jsonb not null default '{}'::jsonb;

alter table public.cro_catalog
  add column if not exists std_price_nonglp bigint;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'cro_quote_style_rules_chk') then
    alter table public.cro_quote_style add constraint cro_quote_style_rules_chk
      check (jsonb_typeof(rules) = 'object' and pg_column_size(rules) <= 8192);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'cro_catalog_std_price_nonglp_check') then
    alter table public.cro_catalog add constraint cro_catalog_std_price_nonglp_check
      check (std_price_nonglp is null or std_price_nonglp >= 0);
  end if;
end $$;

comment on column public.cro_quote_style.rules is
  '견적서 계산 규칙 (0055): { nonGlp: { method, pct, items }, adjust: { tox, pk, other }, discountLimit, round: { unit, mode, at } }. 비면 규칙 없음';
comment on column public.cro_catalog.std_price_nonglp is
  '비GLP 표준가 (0055, 원, VAT 별도). 견적서 계산 규칙이 별도 가격일 때 비GLP 전환 금액을 정한다';

create or replace function public.danchu_schema_version()
returns int
language sql
immutable
as $$ select 55 $$;
comment on function public.danchu_schema_version() is
  '마지막으로 적용한 마이그레이션 번호 (0055). 앱(lib/schema-version.ts REQUIRED_SCHEMA_VERSION)과 npm run check:schema 가 확인한다. 다음 마이그레이션이 새 번호로 바꾼다';
revoke execute on function public.danchu_schema_version() from public, anon, authenticated;
grant execute on function public.danchu_schema_version() to service_role;
