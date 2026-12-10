-- 단추(Danchu) 27차: 기관 견적서 툴 표 (견적서 툴 기능 명세서 v0.2, 2026-12-10)
-- 0026 실행 후 적용. 두 번 실행해도 안전합니다.
--
-- 배경 (2026-12-10 결정, 명세서 4장·6장·9장)
-- 1) 표준 시험: cro_catalog 의 한 행(수행 조합)을 견적서용 "표준 시험"으로 키운다. 분류(Tox·PK·PD·Other), 표준 가격과 그 가격이
--    GLP 기준인지, 비GLP 표준 가격(별도 가격 방식), 가격 구성(항목 차감 방식과 설계 변경 계산), 기본 평가항목 세트, 세부 설명 문구.
--    기존 price_min·price_max(회신 초안용 참고 단가)는 그대로 둔다.
-- 2) 단가표(cro_price_table): 표준 설계에서 달라진 만큼을 계산하는 행. 효력(PD)은 행마다 비용 구분(cost_part)을 달아
--    파라미터를 더할 때 그 구분에 쌓이게 한다 (lib/efficacy.ts COST_PARTS).
-- 3) 계산 규칙(cro_pricing_rules): 기관마다 한 행. 비GLP 전환은 세 방식(정률·항목·별도 가격) 중 기관이 하나를 고른다.
--    계산 순서는 고정이라 표에 두지 않는다 (lib/quote-calc.ts). 결제 조건·유효기간 기본값은 아직 정하지 않아 비워 둘 수 있게 둔다.
-- 4) 견적서(cro_quote_docs)·견적 행(cro_quote_doc_lines): 기관 단독 요청과 여러 기관 비교 회신 둘 다에 쓴다 (2026-12-10 결정).
--    비교 회신이면 rfq_id·invite_id 를 단다. 발송한 판은 고치지 않고 새 판(parent_id, version + 1)을 만든다 (트리거 cro_quote_docs_sent_lock).
--    행마다 계산 내역(steps)·확인 표시(checks)·표준 시험 사본(study)을 저장해 "왜 이 금액인지"를 그대로 다시 보여 준다.
-- 5) 모든 표는 RLS 를 켜고 정책을 두지 않는다 (서버만 service role 로 접근하는 기존 설계).

-- ─────────────────────────────────────────────
-- 0) 선행 마이그레이션 확인 (빠졌으면 여기서 멈춘다)
-- ─────────────────────────────────────────────
do $$
begin
  if to_regprocedure('public.danchu_schema_version()') is null
     or to_regclass('public.cro_catalog') is null
     or to_regclass('public.cro_orgs') is null
     or to_regclass('public.rfq_invites') is null
     or public.danchu_schema_version() < 26 then
    raise exception '0027 을 적용하기 전에 0026 까지 순서대로 적용해 주세요.';
  end if;
end $$;

-- ─────────────────────────────────────────────
-- 1) 표준 시험: cro_catalog 확장
-- ─────────────────────────────────────────────
alter table public.cro_catalog
  add column if not exists quote_class    text,                          -- tox | pk | pd | other. 비우면 category 로 정한다 (lib/quote-calc.ts quoteClassOf)
  add column if not exists std_price      bigint,                        -- 표준 가격 (원, VAT 별도). 표준 설계 + 기본 평가항목 기준
  add column if not exists std_price_glp  boolean not null default true, -- 표준 가격이 GLP 기준인지
  add column if not exists nonglp_price   bigint,                        -- 비GLP 표준 가격 (비GLP 전환 "별도 가격" 방식)
  add column if not exists price_parts    jsonb not null default '[]',   -- 가격 구성 [{key, label, amount}]
  add column if not exists endpoints      jsonb not null default '[]',   -- 기본 평가항목 세트 [{key, label, on}]
  add column if not exists detail         text;                          -- 견적서 시험별 세부 설명 문구

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'cro_catalog_quote_class_check') then
    alter table public.cro_catalog add constraint cro_catalog_quote_class_check
      check (quote_class is null or quote_class in ('tox', 'pk', 'pd', 'other'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'cro_catalog_std_price_check') then
    alter table public.cro_catalog add constraint cro_catalog_std_price_check
      check ((std_price is null or std_price >= 0) and (nonglp_price is null or nonglp_price >= 0));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'cro_catalog_quote_json_check') then
    alter table public.cro_catalog add constraint cro_catalog_quote_json_check
      check (jsonb_typeof(price_parts) = 'array' and jsonb_typeof(endpoints) = 'array');
  end if;
end $$;

-- ─────────────────────────────────────────────
-- 2) 단가표
-- ─────────────────────────────────────────────
create table if not exists public.cro_price_table (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.cro_orgs(id) on delete cascade,
  quote_class text not null check (quote_class in ('tox', 'pk', 'pd', 'other')),
  key         text not null,                      -- 계산 엔진이 찾는 키 (예: group_rat4w). 기관 안에서 하나
  label       text not null,                      -- 화면·견적서에 보이는 이름 (예: 시험군 추가 (랫드 4주))
  unit        text not null,                      -- 군 · 마리(암·수 각) · 장기 · 검체 · 건 등
  amount      bigint not null check (amount >= 0),-- 단위당 원 (VAT 별도)
  cost_part   text check (cost_part is null or cost_part in ('cost_animal', 'cost_dosing', 'cost_eval', 'cost_path', 'cost_report')),
  note        text,
  sort        int not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (org_id, key)
);
create index if not exists cro_price_table_org_idx on public.cro_price_table (org_id, quote_class, sort);
drop trigger if exists cro_price_table_touch on public.cro_price_table;
create trigger cro_price_table_touch before update on public.cro_price_table
  for each row execute function public.touch_updated_at();

-- ─────────────────────────────────────────────
-- 3) 계산 규칙 (기관마다 한 행)
-- ─────────────────────────────────────────────
create table if not exists public.cro_pricing_rules (
  org_id             uuid primary key references public.cro_orgs(id) on delete cascade,
  nonglp_method      text not null default 'rate' check (nonglp_method in ('rate', 'items', 'separate')),
  nonglp_rate        numeric(5,4) not null default 0 check (nonglp_rate >= 0 and nonglp_rate < 1),   -- 정률 차감 (0.2 = 20%)
  nonglp_deduct_keys text[] not null default '{}',                                                    -- 항목 차감: price_parts 의 key
  adjust             jsonb not null default '{}' check (jsonb_typeof(adjust) = 'object'),             -- 분류별 조정률 {"pd": 0, "other": 0.1}
  discount_limit     numeric(5,4) not null default 0 check (discount_limit >= 0 and discount_limit <= 1),
  round_unit         bigint not null default 1 check (round_unit >= 1),                               -- 1 = 절사 없음
  round_mode         text not null default 'floor' check (round_mode in ('floor', 'round', 'ceil')),
  round_at           text not null default 'total' check (round_at in ('line', 'total')),
  vat_rate           numeric(5,4) not null default 0.1 check (vat_rate >= 0 and vat_rate < 1),
  pay_terms          text,                                                                            -- 결제 조건 기본값 (아직 정하지 않음)
  valid_days         int check (valid_days is null or valid_days > 0),                               -- 유효기간 기본값 (발행일부터 일)
  updated_at         timestamptz not null default now()
);
drop trigger if exists cro_pricing_rules_touch on public.cro_pricing_rules;
create trigger cro_pricing_rules_touch before update on public.cro_pricing_rules
  for each row execute function public.touch_updated_at();

-- ─────────────────────────────────────────────
-- 4) 견적서와 견적 행
-- ─────────────────────────────────────────────
create table if not exists public.cro_quote_docs (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.cro_orgs(id) on delete cascade,
  doc_no      text,                                -- 견적번호 (규칙은 아직 정하지 않음). 판이 바뀌어도 같은 번호를 쓴다
  version     int not null default 1 check (version >= 1),
  parent_id   uuid references public.cro_quote_docs(id) on delete set null, -- 이전 판
  rfq_id      uuid references public.rfq_requests(id) on delete set null,   -- 비교 회신이면 그 요청
  invite_id   uuid references public.rfq_invites(id) on delete set null,
  status      text not null default 'draft' check (status in ('draft', 'sent', 'revised', 'expired')),
  client      jsonb not null default '{}' check (jsonb_typeof(client) = 'object'), -- 의뢰자·물질 정보
  terms       jsonb not null default '{}' check (jsonb_typeof(terms) = 'object'),  -- 결제 조건·유효기간·시작 가능일 등 공통 조건
  rule        jsonb not null default '{}' check (jsonb_typeof(rule) = 'object'),   -- 계산에 쓴 규칙 사본 (규칙이 나중에 바뀌어도 이 판은 그대로)
  subtotal    bigint check (subtotal is null or subtotal >= 0),
  total       bigint check (total is null or total >= 0),
  vat         bigint check (vat is null or vat >= 0),
  checks      jsonb not null default '[]' check (jsonb_typeof(checks) = 'array'), -- 할인 한도 초과·수동 조정 등 확인 표시
  template    text,                                -- 견적서 양식 (PR 8)
  valid_until date,
  sent_at     timestamptz,
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists cro_quote_docs_org_idx on public.cro_quote_docs (org_id, created_at desc);
create index if not exists cro_quote_docs_rfq_idx on public.cro_quote_docs (rfq_id) where rfq_id is not null;
create unique index if not exists cro_quote_docs_parent_uq on public.cro_quote_docs (parent_id) where parent_id is not null; -- 한 판의 다음 판은 하나
drop trigger if exists cro_quote_docs_touch on public.cro_quote_docs;
create trigger cro_quote_docs_touch before update on public.cro_quote_docs
  for each row execute function public.touch_updated_at();

create table if not exists public.cro_quote_doc_lines (
  id            uuid primary key default gen_random_uuid(),
  doc_id        uuid not null references public.cro_quote_docs(id) on delete cascade,
  sort          int not null default 0,
  catalog_id    uuid references public.cro_catalog(id) on delete set null,   -- 표준 시험
  name          text not null,
  quote_class   text not null check (quote_class in ('tox', 'pk', 'pd', 'other')),
  want_glp      boolean not null default true,                               -- 의뢰자가 GLP 를 원하는지
  study         jsonb not null default '{}' check (jsonb_typeof(study) = 'object'),   -- 계산 때 쓴 표준 시험 사본
  design        jsonb not null default '{}' check (jsonb_typeof(design) = 'object'),  -- 바뀐 설계 (보여 주기용)
  changes       jsonb not null default '[]' check (jsonb_typeof(changes) = 'array'),  -- 단가표 적용 [{key, qty}]
  discount      numeric(5,4) not null default 0 check (discount >= 0 and discount <= 1),
  manual_amount bigint check (manual_amount is null or manual_amount >= 0),
  manual_reason text,
  amount        bigint not null default 0 check (amount >= 0),               -- 계산 결과 (수동 조정 포함)
  steps         jsonb not null default '[]' check (jsonb_typeof(steps) = 'array'),    -- 계산 내역 [{label, delta, after}]
  checks        jsonb not null default '[]' check (jsonb_typeof(checks) = 'array'),
  created_at    timestamptz not null default now()
);
create index if not exists cro_quote_doc_lines_doc_idx on public.cro_quote_doc_lines (doc_id, sort);

-- 발송한 판은 고치지 않는다. 바뀔 수 있는 것: 상태를 sent → revised(새 판이 나옴) · expired 로, updated_at.
create or replace function public.cro_quote_docs_sent_lock()
returns trigger
language plpgsql
as $$
begin
  if old.status = 'draft' then
    if new.status = 'sent' and new.sent_at is null then
      new.sent_at := now();
    end if;
    return new;
  end if;
  if (new.org_id, new.doc_no, new.version, new.client, new.terms, new.rule, new.subtotal, new.total, new.vat,
      new.checks, new.template, new.valid_until, new.sent_at)
     is distinct from
     (old.org_id, old.doc_no, old.version, old.client, old.terms, old.rule, old.subtotal, old.total, old.vat,
      old.checks, old.template, old.valid_until, old.sent_at)
     -- 요청·초대·이전 판이 지워질 때 on delete set null 로 비는 것은 막지 않는다. 다른 값으로 바꾸는 것만 막는다
     or (new.rfq_id is distinct from old.rfq_id and new.rfq_id is not null)
     or (new.invite_id is distinct from old.invite_id and new.invite_id is not null)
     or (new.parent_id is distinct from old.parent_id and new.parent_id is not null) then
    raise exception 'quote_sent: 발송한 견적서는 고칠 수 없습니다. 새 판을 만들어 주세요';
  end if;
  if new.status is distinct from old.status
     and not (old.status = 'sent' and new.status in ('revised', 'expired')) then
    raise exception 'quote_sent: 발송한 견적서의 상태는 수정본 또는 만료로만 바꿀 수 있습니다';
  end if;
  return new;
end;
$$;
revoke execute on function public.cro_quote_docs_sent_lock() from public, anon, authenticated;
drop trigger if exists cro_quote_docs_sent_lock on public.cro_quote_docs;
create trigger cro_quote_docs_sent_lock before update on public.cro_quote_docs
  for each row execute function public.cro_quote_docs_sent_lock();

-- 견적서는 초안으로만 만든다 (발송은 초안을 거친다)
create or replace function public.cro_quote_docs_insert_check()
returns trigger
language plpgsql
as $$
begin
  if new.status <> 'draft' then
    raise exception 'quote_draft_first: 견적서는 초안으로 만든 뒤 발송합니다';
  end if;
  return new;
end;
$$;
revoke execute on function public.cro_quote_docs_insert_check() from public, anon, authenticated;
drop trigger if exists cro_quote_docs_insert_check on public.cro_quote_docs;
create trigger cro_quote_docs_insert_check before insert on public.cro_quote_docs
  for each row execute function public.cro_quote_docs_insert_check();

-- 견적 행: 초안이 아닌 판의 행은 넣거나 바꾸거나 지울 수 없다. 견적서를 지울 때의 연쇄 삭제는 막지 않는다 (부모가 이미 보이지 않는다)
create or replace function public.cro_quote_doc_lines_sent_lock()
returns trigger
language plpgsql
as $$
declare
  v_new uuid := case when tg_op in ('INSERT', 'UPDATE') then new.doc_id end;
  v_old uuid := case when tg_op in ('UPDATE', 'DELETE') then old.doc_id end;
begin
  if exists (select 1 from public.cro_quote_docs d where d.id in (v_new, v_old) and d.status <> 'draft') then
    raise exception 'quote_sent: 발송한 견적서의 행은 고칠 수 없습니다. 새 판을 만들어 주세요';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;
revoke execute on function public.cro_quote_doc_lines_sent_lock() from public, anon, authenticated;
drop trigger if exists cro_quote_doc_lines_sent_lock on public.cro_quote_doc_lines;
create trigger cro_quote_doc_lines_sent_lock before insert or update or delete on public.cro_quote_doc_lines
  for each row execute function public.cro_quote_doc_lines_sent_lock();

-- ─────────────────────────────────────────────
-- 5) 접근: RLS 켜고 정책 없음 (service role 만)
-- ─────────────────────────────────────────────
alter table public.cro_price_table     enable row level security;
alter table public.cro_pricing_rules   enable row level security;
alter table public.cro_quote_docs      enable row level security;
alter table public.cro_quote_doc_lines enable row level security;

comment on table public.cro_price_table is '견적서 툴 단가표 (0027). 표준 설계에서 달라진 만큼을 계산한다';
comment on table public.cro_pricing_rules is '견적서 툴 기관 계산 규칙 (0027). 계산 순서는 고정이라 lib/quote-calc.ts 에 있다';
comment on table public.cro_quote_docs is '견적서 툴 견적서 (0027). 기관 단독 요청과 비교 회신 둘 다. 발송한 판은 고치지 않고 새 판을 만든다';
comment on table public.cro_quote_doc_lines is '견적서 툴 견적 행 (0027). 계산 내역·사본을 저장해 금액 근거를 다시 보여 준다';

-- ─────────────────────────────────────────────
-- 6) 스키마 판
-- ─────────────────────────────────────────────
create or replace function public.danchu_schema_version()
returns int
language sql
immutable
as $$ select 27 $$;
comment on function public.danchu_schema_version() is
  '마지막으로 적용한 마이그레이션 번호 (0027). 앱(lib/schema-version.ts REQUIRED_SCHEMA_VERSION)과 npm run check:schema 가 확인한다. 다음 마이그레이션이 새 번호로 바꾼다';
revoke execute on function public.danchu_schema_version() from public, anon, authenticated;
grant execute on function public.danchu_schema_version() to service_role;
