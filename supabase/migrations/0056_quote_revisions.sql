-- 단추(Danchu) 56차: 견적서 수정본 (2026-12-11)
-- 0055 실행 후 적용. 두 번 실행해도 안전합니다.
--
-- 1) cro_quote_docs 에 판 칸을 더한다.
--    rev      지금 판 번호. 0 이 처음 판, 1 부터 Rev.1 (견적번호는 그대로 두고 판 번호를 따로 붙인다)
--    rev_at   지금 판을 만든 시각. 처음 판은 비어 있다
--    rev_note 지금 판의 변경 사유 (의뢰자 견적서에 한 줄로 찍힌다, 비우면 안 찍힌다)
--    sent_rev 고객관리에서 적은 보낸 날(sent_at)이 몇 판을 보낸 것인지. 보낸 판은 잠기고, 수정본을 만들어야 고칠 수 있다
-- 2) cro_quote_doc_revs: 지난 판 보관. 수정본을 만들 때 지금 판을 통째로 옮겨 둔다. 견적서를 지우면 함께 지워지고
--    (지운 견적서 보관함에는 revs 로 함께 들어간다), 되살리면 함께 돌아온다.
-- 3) revise_quote_doc(org, id, user): 지금 판을 보관하고 다음 판을 연다. 작성일은 오늘, 유효기간은 같은 길이로 다시 잡는다.
-- 4) trash_quote_doc · restore_quote_doc 을 지난 판까지 옮기도록 바꾼다.
--
-- 되돌리기(앞으로 가는 새 마이그레이션으로): cro_quote_doc_revs · revise_quote_doc 를 지우고, 네 칸과 trash.revs 를 drop column,
-- trash_quote_doc · restore_quote_doc 를 0053 판으로, 스키마 판을 55 로.

do $$ begin
  if public.danchu_schema_version() < 55 then
    raise exception '0055_quote_rules.sql 을 먼저 적용해 주세요';
  end if;
end $$;

-- ─────────────────────────────────────────────
-- 1) 판 칸
-- ─────────────────────────────────────────────
alter table public.cro_quote_docs
  add column if not exists rev      int not null default 0,
  add column if not exists rev_at   timestamptz,
  add column if not exists rev_note text not null default '',
  add column if not exists sent_rev int;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'cro_quote_docs_rev_chk') then
    alter table public.cro_quote_docs add constraint cro_quote_docs_rev_chk
      check (rev between 0 and 99 and (sent_rev is null or sent_rev between 0 and 99) and char_length(rev_note) <= 200);
  end if;
end $$;

-- 이미 보낸 날이 적힌 견적서는 처음 판을 보낸 것으로 본다
update public.cro_quote_docs set sent_rev = 0 where sent_at is not null and sent_rev is null;

comment on column public.cro_quote_docs.rev is '지금 판 번호 (0056). 0 = 처음 판, 1 부터 Rev.1. 견적번호(doc_no)는 판이 바뀌어도 그대로';
comment on column public.cro_quote_docs.rev_at is '지금 판을 만든 시각 (0056). 처음 판은 null. 단추 회신 제출 시각과 견주어 제출한 판이 잠겼는지 본다';
comment on column public.cro_quote_docs.rev_note is '지금 판의 변경 사유 (0056). 비우지 않으면 견적서 거래 조건에 한 줄로 찍힌다';
comment on column public.cro_quote_docs.sent_rev is '보낸 날(sent_at)이 가리키는 판 (0056). sent_rev = rev 이면 보낸 판이라 잠긴다';

-- ─────────────────────────────────────────────
-- 2) 지난 판
-- ─────────────────────────────────────────────
create table if not exists public.cro_quote_doc_revs (
  id          uuid primary key default gen_random_uuid(),
  doc_id      uuid not null references public.cro_quote_docs(id) on delete cascade,
  org_id      uuid not null references public.cro_orgs(id) on delete cascade,
  rev         int not null check (rev between 0 and 98),
  title       text not null default '',
  client      text not null default '',
  substance   text not null default '',
  issued_on   date not null,
  valid_until date,
  rev_note    text not null default '',
  data        jsonb not null check (jsonb_typeof(data) = 'object'),
  supply      bigint not null default 0 check (supply >= 0),
  sent_at     timestamptz,
  made_by     uuid references public.profiles(id) on delete set null,
  made_at     timestamptz not null default now(),
  unique (doc_id, rev)
);
create index if not exists cro_quote_doc_revs_org_idx on public.cro_quote_doc_revs (org_id, doc_id, rev desc);
alter table public.cro_quote_doc_revs enable row level security;
revoke all on public.cro_quote_doc_revs from anon, authenticated;
comment on table public.cro_quote_doc_revs is
  '견적서 지난 판 (0056). 수정본을 만들 때 그 전 판을 그대로 옮겨 둔다. 고치지 않는다. made_at = 다음 판을 만든 시각, sent_at = 이 판을 보낸 날(있으면)';

-- ─────────────────────────────────────────────
-- 3) 수정본 만들기
-- ─────────────────────────────────────────────
create or replace function public.revise_quote_doc(p_org uuid, p_id uuid, p_user uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  d public.cro_quote_docs%rowtype;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
begin
  select * into d from public.cro_quote_docs where id = p_id and org_id = p_org for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if d.rev >= 99 then return jsonb_build_object('ok', false, 'code', 'too_many'); end if;
  if p_user is not null and not exists (select 1 from public.profiles where id = p_user) then p_user := null; end if;
  insert into public.cro_quote_doc_revs (doc_id, org_id, rev, title, client, substance, issued_on, valid_until, rev_note, data, supply, sent_at, made_by)
  values (d.id, d.org_id, d.rev, d.title, d.client, d.substance, d.issued_on, d.valid_until, d.rev_note, d.data, d.supply,
          case when d.sent_at is not null and coalesce(d.sent_rev, 0) = d.rev then d.sent_at end, p_user)
  on conflict (doc_id, rev) do nothing;
  update public.cro_quote_docs set
    rev = d.rev + 1,
    rev_at = now(),
    rev_note = '',
    issued_on = v_today,
    valid_until = case when d.valid_until is null then null else v_today + greatest(d.valid_until - d.issued_on, 0) end
  where id = p_id and org_id = p_org;
  return jsonb_build_object('ok', true, 'id', d.id, 'rev', d.rev + 1);
end;
$$;
revoke execute on function public.revise_quote_doc(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.revise_quote_doc(uuid, uuid, uuid) to service_role;

-- ─────────────────────────────────────────────
-- 4) 지운 견적서: 지난 판까지 함께
-- ─────────────────────────────────────────────
alter table public.cro_quote_doc_trash
  add column if not exists revs jsonb not null default '[]'::jsonb;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'cro_quote_doc_trash_revs_chk') then
    alter table public.cro_quote_doc_trash add constraint cro_quote_doc_trash_revs_chk check (jsonb_typeof(revs) = 'array');
  end if;
end $$;
comment on column public.cro_quote_doc_trash.revs is '지운 견적서의 지난 판 (0056). cro_quote_doc_revs 행 배열. 되살리면 함께 돌아온다';

create or replace function public.trash_quote_doc(p_org uuid, p_id uuid, p_user uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  d public.cro_quote_docs%rowtype;
  v_links jsonb;
  v_revs jsonb;
begin
  delete from public.cro_quote_doc_trash where deleted_at < now() - interval '30 days';
  select * into d from public.cro_quote_docs where id = p_id and org_id = p_org for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  v_links := jsonb_build_object(
    'events',     coalesce((select jsonb_agg(id) from public.cro_crm_events where quote_doc_id = p_id and org_id = p_org), '[]'::jsonb),
    'activities', coalesce((select jsonb_agg(id) from public.cro_crm_activities where quote_doc_id = p_id and org_id = p_org), '[]'::jsonb),
    'tasks',      coalesce((select jsonb_agg(id) from public.cro_crm_tasks where quote_doc_id = p_id and org_id = p_org), '[]'::jsonb)
  );
  v_revs := coalesce((select jsonb_agg(to_jsonb(r) order by r.rev) from public.cro_quote_doc_revs r where r.doc_id = p_id and r.org_id = p_org), '[]'::jsonb);
  insert into public.cro_quote_doc_trash (id, org_id, doc_no, title, row_data, links, revs, deleted_by)
  values (d.id, d.org_id, d.doc_no, d.title, to_jsonb(d), v_links, v_revs, p_user)
  on conflict (id) do update set row_data = excluded.row_data, links = excluded.links, revs = excluded.revs, deleted_by = excluded.deleted_by, deleted_at = now();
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
  -- 0056 전에 지운 견적서에는 판 칸이 없다
  d.rev := coalesce(d.rev, 0);
  d.rev_note := coalesce(d.rev_note, '');
  if d.sent_at is not null and d.sent_rev is null then d.sent_rev := d.rev; end if;
  -- 지운 사이 사라진 요청·작성자 연결은 비운다
  if d.invite_id is not null and not exists (select 1 from public.rfq_invites where id = d.invite_id) then d.invite_id := null; end if;
  if d.created_by is not null and not exists (select 1 from public.profiles where id = d.created_by) then d.created_by := null; end if;
  insert into public.cro_quote_docs select d.*;
  insert into public.cro_quote_doc_revs (id, doc_id, org_id, rev, title, client, substance, issued_on, valid_until, rev_note, data, supply, sent_at, made_by, made_at)
  select r.id, p_id, p_org, r.rev, coalesce(r.title, ''), coalesce(r.client, ''), coalesce(r.substance, ''), r.issued_on, r.valid_until, coalesce(r.rev_note, ''), r.data, coalesce(r.supply, 0), r.sent_at,
         case when r.made_by is not null and exists (select 1 from public.profiles where id = r.made_by) then r.made_by end, coalesce(r.made_at, now())
  from jsonb_populate_recordset(null::public.cro_quote_doc_revs, t.revs) r
  on conflict do nothing;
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

create or replace function public.danchu_schema_version()
returns int
language sql
immutable
as $$ select 56 $$;
comment on function public.danchu_schema_version() is
  '마지막으로 적용한 마이그레이션 번호 (0056). 앱(lib/schema-version.ts REQUIRED_SCHEMA_VERSION)과 npm run check:schema 가 확인한다. 다음 마이그레이션이 새 번호로 바꾼다';
revoke execute on function public.danchu_schema_version() from public, anon, authenticated;
grant execute on function public.danchu_schema_version() to service_role;
