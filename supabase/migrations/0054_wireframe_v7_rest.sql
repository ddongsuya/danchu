-- 단추(Danchu) 54차: 시안 v7 남은 칸 (2026-12-01)
-- 0053 실행 후 적용. 두 번 실행해도 안전합니다.
--
-- 1) cro_crm_deals.won_reasons: 수주(선정) 이유를 여러 개 고른다 (시안 c-deal-won "선정 이유 (여러 개 선택)").
--    won_reason 은 첫 번째 이유로 계속 채워 둔다(예전 화면·내보내기와 맞춤). 분석은 won_reasons 로 센다.
--    이유 목록은 시안대로 시험 역량 · 일정 · 가격 · 기존 거래 · 보고서 품질 · 응답 속도 · 기타.
--    예전 이름 "시험 설계·전문성" 은 "시험 역량" 으로 바꾼다.
--    계약 예정일은 새 칸 없이 expected_on(예상 계약)에 날짜로 넣는다.
-- 2) cro_crm_deals.lost_winner · lost_gap: 실패할 때 선정된 기관과 가격 차이 (알면, 시안 c-deal-lost).
-- 3) cro_crm_contacts.preferred: 선호 연락 (시안 c-client-contacts · c-contact, 예: 메일 후 통화).
--
-- 되돌리기(앞으로 가는 새 마이그레이션으로): 위 네 칸을 drop column, 스키마 판을 53 으로.

do $$ begin
  if public.danchu_schema_version() < 53 then
    raise exception '0053_trash_and_detail_draft.sql 을 먼저 적용해 주세요';
  end if;
end $$;

alter table public.cro_crm_deals
  add column if not exists won_reasons text[] not null default '{}',
  add column if not exists lost_winner text not null default '',
  add column if not exists lost_gap    text not null default '';

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'cro_crm_deals_won_reasons_chk') then
    alter table public.cro_crm_deals add constraint cro_crm_deals_won_reasons_chk
      check (cardinality(won_reasons) <= 7 and char_length(array_to_string(won_reasons, ',')) <= 120);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'cro_crm_deals_lost_winner_chk') then
    alter table public.cro_crm_deals add constraint cro_crm_deals_lost_winner_chk check (char_length(lost_winner) <= 60);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'cro_crm_deals_lost_gap_chk') then
    alter table public.cro_crm_deals add constraint cro_crm_deals_lost_gap_chk check (char_length(lost_gap) <= 40);
  end if;
end $$;

comment on column public.cro_crm_deals.won_reasons is '수주(선정) 이유 여러 개 (0054). lib/crm-deals WON_REASONS 중에서. won_reason 은 첫 번째 이유';
comment on column public.cro_crm_deals.lost_winner is '실패할 때 선정된 기관 (알면, 0054)';
comment on column public.cro_crm_deals.lost_gap is '실패할 때 가격 차이 (알면, 0054). 예: 약 10% 높음';

update public.cro_crm_deals set won_reason = '시험 역량' where won_reason = '시험 설계·전문성';
update public.cro_crm_deals set won_reasons = array[won_reason]
  where won_reason <> '' and cardinality(won_reasons) = 0;
update public.cro_crm_deals set won_reasons = array_replace(won_reasons, '시험 설계·전문성', '시험 역량')
  where '시험 설계·전문성' = any(won_reasons);

alter table public.cro_crm_contacts
  add column if not exists preferred text not null default '';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'cro_crm_contacts_preferred_chk') then
    alter table public.cro_crm_contacts add constraint cro_crm_contacts_preferred_chk check (char_length(preferred) <= 40);
  end if;
end $$;
comment on column public.cro_crm_contacts.preferred is '선호 연락 (0054). 예: 메일 후 통화';

create or replace function public.danchu_schema_version()
returns int
language sql
immutable
as $$ select 54 $$;
comment on function public.danchu_schema_version() is
  '마지막으로 적용한 마이그레이션 번호 (0054). 앱(lib/schema-version.ts REQUIRED_SCHEMA_VERSION)과 npm run check:schema 가 확인한다. 다음 마이그레이션이 새 번호로 바꾼다';
revoke execute on function public.danchu_schema_version() from public, anon, authenticated;
grant execute on function public.danchu_schema_version() to service_role;
