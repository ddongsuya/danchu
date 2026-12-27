-- 단추(Danchu) 57차: 기관별 견적 설계도 추가 규칙 (2026-12-12)
-- 0056 실행 후 적용. 두 번 실행해도 안전합니다.
--
-- cro_blueprint_rules: 기관마다 "이 조건이면 이것을 더한다"는 규칙 (lib/blueprint.ts).
--   cond     조건 (시험·투여 기간·동물종·경로·GLP·함께 든 시험)
--   actions  하는 일 (평가항목·다른 시험·비용 줄·회복군), 5개까지
--   mode     suggest = 견적서에 제안으로만, auto = 시험을 넣을 때 바로
--   status   draft = AI 초안 등 확인 전, on = 기관이 확인해 씀, off = 꺼 둠. on 만 견적서에 쓴다
--   origin   manual = 기관이 직접, ai = 과거 견적서에서 AI 가 뽑음, learned = 견적서를 쓰며 쌓인 것
--   evidence 근거 (예: 과거 견적서 5건 중 4건). 파일 이름까지만 담는다
-- 기관 안에서만 쓰는 값이라 의뢰자에게 보이는 곳이 없다. 저장은 service role 로만 (RLS 켜고 anon·authenticated 권한 없음).
--
-- 되돌리기(앞으로 가는 새 마이그레이션으로): drop table cro_blueprint_rules, 스키마 판을 56 으로.

do $$ begin
  if public.danchu_schema_version() < 56 then
    raise exception '0056_quote_revisions.sql 을 먼저 적용해 주세요';
  end if;
end $$;

create table if not exists public.cro_blueprint_rules (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.cro_orgs(id) on delete cascade,
  cond        jsonb not null default '{}'::jsonb,
  actions     jsonb not null default '[]'::jsonb,
  mode        text not null default 'suggest',
  status      text not null default 'draft',
  origin      text not null default 'manual',
  evidence    jsonb,
  note        text not null default '',
  sort        int not null default 0,
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint cro_blueprint_rules_mode_chk check (mode in ('suggest', 'auto')),
  constraint cro_blueprint_rules_status_chk check (status in ('draft', 'on', 'off')),
  constraint cro_blueprint_rules_origin_chk check (origin in ('manual', 'ai', 'learned')),
  constraint cro_blueprint_rules_cond_chk check (jsonb_typeof(cond) = 'object' and pg_column_size(cond) <= 4096),
  constraint cro_blueprint_rules_actions_chk check (jsonb_typeof(actions) = 'array' and jsonb_array_length(actions) between 1 and 5 and pg_column_size(actions) <= 4096),
  constraint cro_blueprint_rules_evidence_chk check (evidence is null or (jsonb_typeof(evidence) = 'object' and pg_column_size(evidence) <= 4096)),
  constraint cro_blueprint_rules_note_chk check (char_length(note) <= 300),
  constraint cro_blueprint_rules_sort_chk check (sort between 0 and 10000)
);

create index if not exists cro_blueprint_rules_org_idx on public.cro_blueprint_rules (org_id, status, sort);

alter table public.cro_blueprint_rules enable row level security;
revoke all on public.cro_blueprint_rules from anon, authenticated;

comment on table public.cro_blueprint_rules is '기관별 견적 설계도의 추가 규칙 (0057). 조건이 맞는 시험에 평가항목·시험·비용 줄·회복군을 더한다. status = on 만 견적서에 쓴다. 기관 안에서만 쓴다';

create or replace function public.danchu_schema_version()
returns int
language sql
immutable
as $$ select 57 $$;
comment on function public.danchu_schema_version() is
  '마지막으로 적용한 마이그레이션 번호 (0057). 앱(lib/schema-version.ts REQUIRED_SCHEMA_VERSION)과 npm run check:schema 가 확인한다. 다음 마이그레이션이 새 번호로 바꾼다';
revoke execute on function public.danchu_schema_version() from public, anon, authenticated;
grant execute on function public.danchu_schema_version() to service_role;
