-- 단추(Danchu) 61차: 단가표 한 장·개별 분석·묶음 (2026-12-22)
-- 0060 실행 후 적용. 두 번 실행해도 안전합니다.
--
-- 1) cro_price_items.category·unit: 기관이 분류와 단위를 추가할 수 있게 고정 목록 검사를 형식 검사로 바꾼다.
--    추가한 분류는 'c_' 로, 추가한 단위는 'u:' 로 시작한다. 처음 분류 9개와 단위 10개는 그대로다.
-- 2) cro_price_settings.sheet: 단가표 모양 (분류 이름·순서·숨김, 칸, 칸마다 고르는 값, 추가한 단위). 비면 처음 모양.
-- 3) cro_std_sheets: 기관이 정한 개별 분석 설정(kind=analysis)과 시험 묶음(kind=bundle). key 는 분석·묶음 이름표.
-- 모두 서버(service role)만 읽고 쓴다. 기관 확인은 앱이 세션의 기관 id 로 한다.
--
-- 되돌리기(앞으로 가는 새 마이그레이션으로): c_·u: 로 시작하는 단가를 숨긴 뒤 0047 의 검사를 다시 걸고,
--   cro_std_sheets 표와 cro_price_settings.sheet 칸을 지우고, 스키마 판을 60 으로.

do $$ begin
  if public.danchu_schema_version() < 60 then
    raise exception '0060_blueprint_memory.sql 을 먼저 적용해 주세요';
  end if;
end $$;

alter table public.cro_price_items drop constraint if exists cro_price_items_category_check;
alter table public.cro_price_items add constraint cro_price_items_category_check
  check (category in ('animal', 'housing', 'model', 'dosing', 'observe', 'molecular', 'pathology', 'imaging', 'report') or category ~ '^c_[a-z0-9]{1,20}$');
alter table public.cro_price_items drop constraint if exists cro_price_items_unit_check;
alter table public.cro_price_items add constraint cro_price_items_unit_check
  check (unit in ('head', 'head_day', 'cage_day', 'head_time', 'head_hour', 'sample_item', 'sample_panel', 'slide', 'lot', 'each') or (unit like 'u:%' and char_length(unit) between 3 and 22));

alter table public.cro_price_settings add column if not exists sheet jsonb check (sheet is null or jsonb_typeof(sheet) = 'object');
comment on column public.cro_price_settings.sheet is '단가표 모양 (0061). 분류·칸·고르는 값·추가한 단위. null 이면 처음 모양 (lib/price-sheet.ts)';

create table if not exists public.cro_std_sheets (
  org_id     uuid not null references public.cro_orgs(id) on delete cascade,
  kind       text not null check (kind in ('analysis', 'bundle')),
  key        text not null check (char_length(key) between 1 and 60),
  data       jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object'),
  updated_at timestamptz not null default now(),
  primary key (org_id, kind, key)
);
comment on table public.cro_std_sheets is '기관이 정한 개별 분석 설정과 시험 묶음 (0061). 금액은 기관이 넣은 값만 담는다';
alter table public.cro_std_sheets enable row level security;
revoke all on public.cro_std_sheets from anon, authenticated;

drop trigger if exists cro_std_sheets_touch on public.cro_std_sheets;
create trigger cro_std_sheets_touch before update on public.cro_std_sheets
  for each row execute function public.touch_updated_at();

create or replace function public.danchu_schema_version()
returns int
language sql
immutable
as $$ select 61 $$;
comment on function public.danchu_schema_version() is
  '마지막으로 적용한 마이그레이션 번호 (0061). 앱(lib/schema-version.ts REQUIRED_SCHEMA_VERSION)과 npm run check:schema 가 확인한다. 다음 마이그레이션이 새 번호로 바꾼다';
revoke execute on function public.danchu_schema_version() from public, anon, authenticated;
grant execute on function public.danchu_schema_version() to service_role;
