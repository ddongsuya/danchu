-- 0056: 견적서 수정본 (cro_quote_docs.rev · cro_quote_doc_revs · revise_quote_doc · 지운 견적서와 지난 판)
do $$
declare
  o uuid := pg_temp.t_org('수정본 기관 0056');
  other uuid := pg_temp.t_org('다른 기관 0056');
  d uuid;
  r jsonb;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
begin
  perform pg_temp.t_assert(public.danchu_schema_version() >= 56, '판 56 이상');

  insert into public.cro_quote_docs (org_id, doc_no, client, issued_on, valid_until, data, supply, sent_at, sent_rev)
  values (o, 'Q-2612-901', '의뢰사', date '2026-12-01', date '2026-12-31', '{"tests":[],"discount":0}'::jsonb, 1000, now() - interval '1 day', 0)
  returning id into d;
  perform pg_temp.t_eq((select rev from public.cro_quote_docs where id = d), 0, '처음 판은 0');

  -- 다른 기관은 만들 수 없다
  r := public.revise_quote_doc(other, d, null);
  perform pg_temp.t_eq(r->>'code', 'not_found', '다른 기관의 견적서는 수정본을 만들 수 없다');

  -- 수정본 만들기
  r := public.revise_quote_doc(o, d, null);
  perform pg_temp.t_eq((r->>'rev')::int, 1, 'Rev.1');
  perform pg_temp.t_eq((select rev from public.cro_quote_docs where id = d), 1, '지금 판 1');
  perform pg_temp.t_assert((select rev_at is not null from public.cro_quote_docs where id = d), '판 만든 시각');
  perform pg_temp.t_eq((select issued_on from public.cro_quote_docs where id = d), v_today, '새 판 작성일은 오늘');
  perform pg_temp.t_eq((select valid_until - issued_on from public.cro_quote_docs where id = d), 30, '유효기간 길이는 그대로 (30일)');
  perform pg_temp.t_eq((select count(*)::int from public.cro_quote_doc_revs where doc_id = d), 1, '지난 판 하나 보관');
  perform pg_temp.t_eq((select issued_on from public.cro_quote_doc_revs where doc_id = d and rev = 0), date '2026-12-01', '지난 판 작성일 그대로');
  perform pg_temp.t_eq((select supply from public.cro_quote_doc_revs where doc_id = d and rev = 0), 1000::bigint, '지난 판 금액 그대로');
  perform pg_temp.t_assert((select sent_at is not null from public.cro_quote_doc_revs where doc_id = d and rev = 0), '보낸 판은 보낸 날도 함께');

  -- 보내지 않은 판을 다시 수정본으로: 보낸 날은 붙지 않는다
  update public.cro_quote_docs set rev_note = '시험 1건 추가', supply = 2000 where id = d;
  r := public.revise_quote_doc(o, d, null);
  perform pg_temp.t_eq((r->>'rev')::int, 2, 'Rev.2');
  perform pg_temp.t_assert((select sent_at is null from public.cro_quote_doc_revs where doc_id = d and rev = 1), '보내지 않은 판은 보낸 날 없음');
  perform pg_temp.t_eq((select rev_note from public.cro_quote_doc_revs where doc_id = d and rev = 1), '시험 1건 추가', '변경 사유도 보관');
  perform pg_temp.t_eq((select rev_note from public.cro_quote_docs where id = d), '', '새 판 변경 사유는 비운다');

  -- 판 번호 범위
  begin
    update public.cro_quote_docs set rev = 100 where id = d;
    raise exception 'ASSERT 실패: 판 100';
  exception when check_violation then null;
  end;

  -- 지우면 지난 판도 보관함으로, 되살리면 함께 돌아온다
  r := public.trash_quote_doc(o, d, null);
  perform pg_temp.t_eq(r->>'ok', 'true', '지우기');
  perform pg_temp.t_eq((select count(*)::int from public.cro_quote_doc_revs where doc_id = d), 0, '지운 견적서의 지난 판은 표에서 빠진다');
  perform pg_temp.t_eq((select jsonb_array_length(revs) from public.cro_quote_doc_trash where id = d), 2, '보관함에 지난 판 2개');
  r := public.restore_quote_doc(o, d);
  perform pg_temp.t_eq(r->>'ok', 'true', '되살리기');
  perform pg_temp.t_eq((select rev from public.cro_quote_docs where id = d), 2, '되살려도 지금 판 2');
  perform pg_temp.t_eq((select count(*)::int from public.cro_quote_doc_revs where doc_id = d), 2, '지난 판 2개 돌아옴');
  perform pg_temp.t_eq((select supply from public.cro_quote_doc_revs where doc_id = d and rev = 1), 2000::bigint, '돌아온 지난 판 금액');

  -- 0056 전에 지운 견적서(판 칸 없음)도 되살린다
  insert into public.cro_quote_doc_trash (id, org_id, doc_no, title, row_data)
  values (gen_random_uuid(), o, 'Q-2612-902', '', jsonb_build_object('id', gen_random_uuid(), 'org_id', o, 'doc_no', 'Q-2612-902', 'title', '', 'client', '', 'substance', '',
    'issued_on', '2026-12-01', 'status', 'draft', 'data', '{}'::jsonb, 'supply', 0, 'memo', '', 'created_at', now(), 'updated_at', now(), 'sent_at', now()))
  returning id into d;
  update public.cro_quote_doc_trash set row_data = jsonb_set(row_data, '{id}', to_jsonb(d)) where id = d;
  r := public.restore_quote_doc(o, d);
  perform pg_temp.t_eq(r->>'ok', 'true', '예전 보관함 행 되살리기');
  perform pg_temp.t_eq((select rev from public.cro_quote_docs where id = d), 0, '판 칸 없던 행은 처음 판');
  perform pg_temp.t_eq((select sent_rev from public.cro_quote_docs where id = d), 0, '보낸 날이 있으면 처음 판을 보낸 것');
end $$;
