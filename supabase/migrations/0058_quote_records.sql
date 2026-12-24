-- 단추(Danchu) 58차: 견적 설계도가 배우는 견적 이력 (2026-12-12)
-- 0057 실행 후 적용. 두 번 실행해도 안전합니다.
--
-- cro_quote_records: 기관이 올린 과거 견적서를 정리한 기록 (lib/quote-records.ts)
--   label     화면에 보이는 이름 (파일 이름). 의뢰사 이름·메일·전화는 가려서 넣는다
--   quoted_on 견적 날짜 (모르면 비움). 금액은 최근 견적서를 더 믿는다
--   tests     시험 구성·조건·더한 평가항목·비용 줄·회복군. 원본 파일은 남기지 않는다
--   단추 견적서 툴에서 보낸 견적서는 cro_quote_docs 에서 그때그때 기록으로 바꿔 세므로 여기 넣지 않는다
-- cro_blueprint_dismissed: 기관이 "버리기"한 AI 초안의 지문. 다시 세어도 같은 초안을 내지 않는다
-- 기관 안에서만 쓰는 값이라 의뢰자에게 보이는 곳이 없다. 저장은 service role 로만 (RLS 켜고 anon·authenticated 권한 없음).
--
-- 되돌리기(앞으로 가는 새 마이그레이션으로): drop table cro_blueprint_dismissed, cro_quote_records, 스키마 판을 57 로.

do $$ begin
  if public.danchu_schema_version() < 57 then
    raise exception '0057_quote_blueprint.sql 을 먼저 적용해 주세요';
  end if;
end $$;

create table if not exists public.cro_quote_records (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.cro_orgs(id) on delete cascade,
  label       text not null default '',
  quoted_on   date,
  tests       jsonb not null default '[]'::jsonb,
  via         text not null default 'web',
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  constraint cro_quote_records_label_chk check (char_length(label) <= 80),
  constraint cro_quote_records_via_chk check (via in ('web', 'agent')),
  constraint cro_quote_records_tests_chk check (jsonb_typeof(tests) = 'array' and jsonb_array_length(tests) between 1 and 60 and pg_column_size(tests) <= 65536)
);

create index if not exists cro_quote_records_org_idx on public.cro_quote_records (org_id, quoted_on desc nulls last, created_at desc);

alter table public.cro_quote_records enable row level security;
revoke all on public.cro_quote_records from anon, authenticated;

comment on table public.cro_quote_records is '견적 설계도가 배우는 과거 견적서 기록 (0058). 시험 구성·조건·더한 항목만. 원본 파일·의뢰사 이름은 두지 않는다. 기관 안에서만 쓴다';

create table if not exists public.cro_blueprint_dismissed (
  org_id      uuid not null references public.cro_orgs(id) on delete cascade,
  fp          text not null,
  created_at  timestamptz not null default now(),
  primary key (org_id, fp),
  constraint cro_blueprint_dismissed_fp_chk check (char_length(fp) between 1 and 2000)
);

alter table public.cro_blueprint_dismissed enable row level security;
revoke all on public.cro_blueprint_dismissed from anon, authenticated;

comment on table public.cro_blueprint_dismissed is '기관이 버린 견적 설계도 초안의 지문 (0058, lib/quote-records draftFingerprint). 다시 세어도 같은 초안을 내지 않는다';

create or replace function public.danchu_schema_version()
returns int
language sql
immutable
as $$ select 58 $$;
comment on function public.danchu_schema_version() is
  '마지막으로 적용한 마이그레이션 번호 (0058). 앱(lib/schema-version.ts REQUIRED_SCHEMA_VERSION)과 npm run check:schema 가 확인한다. 다음 마이그레이션이 새 번호로 바꾼다';
revoke execute on function public.danchu_schema_version() from public, anon, authenticated;
grant execute on function public.danchu_schema_version() to service_role;
