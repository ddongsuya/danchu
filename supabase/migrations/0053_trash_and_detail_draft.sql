-- 단추(Danchu) 53차: 지운 견적서 되살리기, 2차 회신 자동 저장 (2026-12-01, 시안 v7 남은 서버 기능)
-- 0052 실행 후 적용. 두 번 실행해도 안전합니다.
--
-- 1) cro_quote_doc_trash: 기관이 지운 견적서를 30일 보관한다. 지울 때 행 전체와, 이 견적서를 가리키던
--    CRM 일정·활동·할 일의 id 를 함께 넣고 원본은 지운다(다른 조회는 그대로 둔다). 되살리면 같은 id·번호로 다시 넣고
--    가리키던 연결을 되돌린다. 30일 지난 것은 trash_quote_doc 이 부를 때마다 지운다.
--    서버(service role)만 읽고 쓴다.
-- 2) rfq_detail_targets.draft · draft_at: 2차 회신을 보내기 전 자동 저장한 입력(고친 줄·전체 기간·남길 말).
--    보낸 뒤(status <> 'sent')에는 0042 잠금 트리거가 보낸 값만 막으므로 draft 는 비운다.
--
-- 되돌리기(앞으로 가는 새 마이그레이션으로): trash_quote_doc · restore_quote_doc 함수와 cro_quote_doc_trash 를 지우고,
-- rfq_detail_targets 의 draft · draft_at 을 drop column, 스키마 판을 52 로.

do $$ begin
  if public.danchu_schema_version() < 52 then
    raise exception '0052_award_pdf_optional.sql 을 먼저 적용해 주세요';
  end if;
end $$;

-- ─────────────────────────────────────────────
-- 1) 지운 견적서
-- ─────────────────────────────────────────────
create table if not exists public.cro_quote_doc_trash (
  id          uuid primary key,                     -- 지운 견적서의 원래 id
  org_id      uuid not null references public.cro_orgs(id) on delete cascade,
  doc_no      text not null,
  title       text not null default '',
  row_data    jsonb not null check (jsonb_typeof(row_data) = 'object'),
  links       jsonb not null default '{}'::jsonb check (jsonb_typeof(links) = 'object'),
  deleted_by  uuid references public.profiles(id) on delete set null,
  deleted_at  timestamptz not null default now()
);
create index if not exists cro_quote_doc_trash_org_idx on public.cro_quote_doc_trash (org_id, deleted_at desc);
alter table public.cro_quote_doc_trash enable row level security;
revoke all on public.cro_quote_doc_trash from anon, authenticated;
comment on table public.cro_quote_doc_trash is
  '기관이 지운 견적서 (0053). 30일 보관 뒤 지운다. row_data = cro_quote_docs 행, links = {events, activities, tasks} 가리키던 id';

create or replace function public.trash_quote_doc(p_org uuid, p_id uuid, p_user uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  d public.cro_quote_docs%rowtype;
  v_links jsonb;
begin
  delete from public.cro_quote_doc_trash where deleted_at < now() - interval '30 days';
  select * into d from public.cro_quote_docs where id = p_id and org_id = p_org for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  v_links := jsonb_build_object(
    'events',     coalesce((select jsonb_agg(id) from public.cro_crm_events where quote_doc_id = p_id and org_id = p_org), '[]'::jsonb),
    'activities', coalesce((select jsonb_agg(id) from public.cro_crm_activities where quote_doc_id = p_id and org_id = p_org), '[]'::jsonb),
    'tasks',      coalesce((select jsonb_agg(id) from public.cro_crm_tasks where quote_doc_id = p_id and org_id = p_org), '[]'::jsonb)
  );
  insert into public.cro_quote_doc_trash (id, org_id, doc_no, title, row_data, links, deleted_by)
  values (d.id, d.org_id, d.doc_no, d.title, to_jsonb(d), v_links, p_user)
  on conflict (id) do update set row_data = excluded.row_data, links = excluded.links, deleted_by = excluded.deleted_by, deleted_at = now();
  delete from public.cro_quote_docs where id = p_id and org_id = p_org;
  return jsonb_build_object('ok', true, 'id', d.id, 'doc_no', d.doc_no);
end;
$$;
revoke execute on function public.trash_quote_doc(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.trash_quote_doc(uuid, uuid, uuid) to service_role;

create or replace function public.restore_quote_doc(p_org uuid, p_id uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  t public.cro_quote_doc_trash%rowtype;
  d public.cro_quote_docs%rowtype;
begin
  select * into t from public.cro_quote_doc_trash where id = p_id and org_id = p_org for update;
  if not found or t.deleted_at < now() - interval '30 days' then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  d := jsonb_populate_record(null::public.cro_quote_docs, t.row_data);
  if exists (select 1 from public.cro_quote_docs where org_id = p_org and doc_no = d.doc_no) then
    return jsonb_build_object('ok', false, 'code', 'doc_no_taken', 'doc_no', d.doc_no);
  end if;
  -- 지운 사이 사라진 요청·작성자 연결은 비운다
  if d.invite_id is not null and not exists (select 1 from public.rfq_invites where id = d.invite_id) then d.invite_id := null; end if;
  if d.created_by is not null and not exists (select 1 from public.profiles where id = d.created_by) then d.created_by := null; end if;
  insert into public.cro_quote_docs select d.*;
  update public.cro_crm_events set quote_doc_id = p_id
    where org_id = p_org and quote_doc_id is null and id in (select (x #>> '{}')::uuid from jsonb_array_elements(t.links -> 'events') x);
  update public.cro_crm_activities set quote_doc_id = p_id
    where org_id = p_org and quote_doc_id is null and id in (select (x #>> '{}')::uuid from jsonb_array_elements(t.links -> 'activities') x);
  update public.cro_crm_tasks set quote_doc_id = p_id
    where org_id = p_org and quote_doc_id is null and id in (select (x #>> '{}')::uuid from jsonb_array_elements(t.links -> 'tasks') x);
  delete from public.cro_quote_doc_trash where id = p_id;
  return jsonb_build_object('ok', true, 'id', d.id, 'doc_no', d.doc_no);
end;
$$;
revoke execute on function public.restore_quote_doc(uuid, uuid) from public, anon, authenticated;
grant execute on function public.restore_quote_doc(uuid, uuid) to service_role;

-- ─────────────────────────────────────────────
-- 2) 2차 회신 자동 저장
-- ─────────────────────────────────────────────
alter table public.rfq_detail_targets
  add column if not exists draft    jsonb check (draft is null or (jsonb_typeof(draft) = 'object' and pg_column_size(draft) <= 32768)),
  add column if not exists draft_at timestamptz;
comment on column public.rfq_detail_targets.draft is
  '보내기 전 자동 저장한 2차 회신 입력 (0053). {revise, picked, rows, weeks, note}. 보내면 비운다';

create or replace function public.danchu_schema_version()
returns int
language sql
immutable
as $$ select 53 $$;
comment on function public.danchu_schema_version() is
  '마지막으로 적용한 마이그레이션 번호 (0053). 앱(lib/schema-version.ts REQUIRED_SCHEMA_VERSION)과 npm run check:schema 가 확인한다. 다음 마이그레이션이 새 번호로 바꾼다';
revoke execute on function public.danchu_schema_version() from public, anon, authenticated;
grant execute on function public.danchu_schema_version() to service_role;
