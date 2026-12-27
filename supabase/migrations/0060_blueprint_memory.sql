-- 단추(Danchu) 60차: 기관 전용 AI 기억 스위치 (2026-12-14)
-- 0059 실행 후 적용. 두 번 실행해도 안전합니다.
--
-- cro_quote_style.memory_on: "AI 기억 쓰기" (기본 켜짐). 켜 두면 견적서 편집 화면의 "비슷한 지난 견적" 칸과
--   견적 에이전트(quote_memory)가 이 기관의 견적 기록(cro_quote_records, 보낸 cro_quote_docs)만 본다.
--   다른 기관 기록과 섞지 않고 모델 훈련에 쓰지 않는다. 꺼도 기록과 설계도 규칙은 그대로 남는다.
--
-- 되돌리기(앞으로 가는 새 마이그레이션으로): alter table cro_quote_style drop column memory_on, 스키마 판을 59 로.

do $$ begin
  if public.danchu_schema_version() < 59 then
    raise exception '0059_blueprint_usage.sql 을 먼저 적용해 주세요';
  end if;
end $$;

alter table public.cro_quote_style add column if not exists memory_on boolean not null default true;

comment on column public.cro_quote_style.memory_on is 'AI 기억 쓰기 (0060). 켜면 견적서 화면과 견적 에이전트가 이 기관의 지난 견적 기록만 본다. 다른 기관과 섞지 않고 훈련에 쓰지 않는다';

create or replace function public.danchu_schema_version()
returns int
language sql
immutable
as $$ select 60 $$;
comment on function public.danchu_schema_version() is
  '마지막으로 적용한 마이그레이션 번호 (0060). 앱(lib/schema-version.ts REQUIRED_SCHEMA_VERSION)과 npm run check:schema 가 확인한다. 다음 마이그레이션이 새 번호로 바꾼다';
revoke execute on function public.danchu_schema_version() from public, anon, authenticated;
grant execute on function public.danchu_schema_version() to service_role;
