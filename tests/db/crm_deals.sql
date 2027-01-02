-- 0038: 기관 CRM 안건. 실패는 사유가 있어야 하고, 끝난 안건만 closed_at 을 갖는다. 단추 요청 하나는 기관마다 안건 하나
do $$
declare
  o uuid := pg_temp.t_org('CRM 기관');
  r uuid := pg_temp.t_rfq('CRM-1');
  inv uuid := pg_temp.t_invite(r, o);
  c uuid;
  d uuid;
begin
  insert into public.cro_crm_companies (org_id, name) values (o, '가람바이오') returning id into c;
  insert into public.cro_crm_deals (org_id, company_id, title, source, invite_id) values (o, c, '13주 반복투여독성', 'danchu', inv) returning id into d;
  perform pg_temp.t_eq((select stage from public.cro_crm_deals where id = d), 'inquiry', '새 안건은 문의 단계');
  perform pg_temp.t_eq((select status from public.cro_crm_deals where id = d), 'open', '새 안건은 진행');

  -- 같은 초대로 두 번째 안건은 안 된다 (같은 기관)
  begin
    insert into public.cro_crm_deals (org_id, title, source, invite_id) values (o, '중복', 'danchu', inv);
    raise exception 'ASSERT 실패: 같은 단추 요청으로 안건 두 개';
  exception when unique_violation then null;
  end;

  -- 실패는 사유가 있어야 한다
  begin
    update public.cro_crm_deals set status = 'lost', closed_at = now() where id = d;
    raise exception 'ASSERT 실패: 사유 없는 실패';
  exception when check_violation then null;
  end;
  -- 끝난 안건은 closed_at 이 있어야 한다
  begin
    update public.cro_crm_deals set status = 'won' where id = d;
    raise exception 'ASSERT 실패: closed_at 없는 수주';
  exception when check_violation then null;
  end;
  update public.cro_crm_deals set status = 'lost', closed_at = now(), lost_reason = '가격' where id = d;
  perform pg_temp.t_eq((select lost_reason from public.cro_crm_deals where id = d), '가격', '사유와 함께 실패');

  -- 단계 이력: 안건을 지우면 같이 지워진다
  insert into public.cro_crm_deal_history (org_id, deal_id, to_stage, to_status, actor) values (o, d, 'inquiry', 'open', 'danchu');
  insert into public.cro_crm_activities (org_id, deal_id, kind, body) values (o, d, 'memo', '고객사 없이 안건에만 붙은 메모');
  delete from public.cro_crm_deals where id = d;
  perform pg_temp.t_eq((select count(*)::int from public.cro_crm_deal_history where deal_id = d), 0, '안건과 이력이 함께 지워짐');
  perform pg_temp.t_eq((select count(*)::int from public.cro_crm_activities where deal_id = d), 0, '안건과 기록이 함께 지워짐');

  perform pg_temp.t_assert(not has_table_privilege('authenticated', 'public.cro_crm_deals', 'select'), 'authenticated 는 안건을 못 읽음');
  perform pg_temp.t_assert(not has_table_privilege('anon', 'public.cro_crm_deal_history', 'insert'), 'anon 은 이력을 못 씀');
  perform pg_temp.t_assert(public.danchu_schema_version() >= 51, '판 51 이상');
end $$;

-- 0051: 수주 이유(won_reason·won_note), 기록 첨부(files, 배열 10개까지), 비공개 버킷 crm-files
do $$
declare
  o uuid := pg_temp.t_org('CRM 기관 0051');
  d uuid;
  a uuid;
begin
  insert into public.cro_crm_deals (org_id, title) values (o, '수주 이유 안건') returning id into d;
  perform pg_temp.t_eq((select won_reason from public.cro_crm_deals where id = d), '', '수주 이유는 빈 값으로 시작');
  -- 수주 이유는 비어 있어도 된다 (단추가 저절로 수주로 바꾼 안건)
  update public.cro_crm_deals set status = 'won', closed_at = now(), stage = 'contract' where id = d;
  update public.cro_crm_deals set won_reason = '시험 역량', won_note = '회복군 제외안' where id = d;
  perform pg_temp.t_eq((select won_reason from public.cro_crm_deals where id = d), '시험 역량', '수주 이유 저장');
  begin
    update public.cro_crm_deals set won_reason = repeat('가', 41) where id = d;
    raise exception 'ASSERT 실패: 41자 수주 이유';
  exception when check_violation then null;
  end;

  insert into public.cro_crm_activities (org_id, deal_id, kind, body) values (o, d, 'meeting', '회의록') returning id into a;
  perform pg_temp.t_eq((select jsonb_array_length(files) from public.cro_crm_activities where id = a), 0, '첨부는 빈 배열로 시작');
  update public.cro_crm_activities set files = (select jsonb_agg(jsonb_build_object('path', 'p' || i, 'name', 'n' || i, 'size', 1, 'type', 'audio/mp4')) from generate_series(1, 10) i) where id = a;
  perform pg_temp.t_eq((select jsonb_array_length(files) from public.cro_crm_activities where id = a), 10, '첨부 10개까지');
  begin
    update public.cro_crm_activities set files = files || '[{"path":"p11","name":"n11","size":1,"type":""}]'::jsonb where id = a;
    raise exception 'ASSERT 실패: 첨부 11개';
  exception when check_violation then null;
  end;
  begin
    update public.cro_crm_activities set files = '{}'::jsonb where id = a;
    raise exception 'ASSERT 실패: 배열이 아닌 첨부';
  exception when check_violation then null;
  end;
  perform pg_temp.t_assert(exists (select 1 from storage.buckets where id = 'crm-files' and not public), '비공개 버킷 crm-files');
end $$;

-- 0054: 선정 이유 여러 개(won_reasons, 7개까지), 실패의 선정된 기관·가격 차이, 담당자 선호 연락
do $$
declare
  o uuid := pg_temp.t_org('CRM 기관 0054');
  c uuid;
  d uuid;
  p uuid;
begin
  insert into public.cro_crm_deals (org_id, title) values (o, '선정 이유 안건') returning id into d;
  perform pg_temp.t_eq((select cardinality(won_reasons) from public.cro_crm_deals where id = d), 0, '선정 이유는 빈 배열로 시작');
  update public.cro_crm_deals set status = 'won', stage = 'contract', closed_at = now(), won_reason = '시험 역량', won_reasons = array['시험 역량', '일정'] where id = d;
  perform pg_temp.t_eq((select array_to_string(won_reasons, ',') from public.cro_crm_deals where id = d), '시험 역량,일정', '선정 이유 두 개 저장');
  begin
    update public.cro_crm_deals set won_reasons = array['1','2','3','4','5','6','7','8'] where id = d;
    raise exception 'ASSERT 실패: 선정 이유 8개';
  exception when check_violation then null;
  end;
  update public.cro_crm_deals set status = 'lost', lost_reason = '가격', won_reason = '', won_reasons = '{}', lost_winner = '다른 기관', lost_gap = '약 10% 높음' where id = d;
  perform pg_temp.t_eq((select lost_gap from public.cro_crm_deals where id = d), '약 10% 높음', '가격 차이 저장');
  begin
    update public.cro_crm_deals set lost_gap = repeat('가', 41) where id = d;
    raise exception 'ASSERT 실패: 41자 가격 차이';
  exception when check_violation then null;
  end;

  insert into public.cro_crm_companies (org_id, name) values (o, '선호 연락 고객사') returning id into c;
  insert into public.cro_crm_contacts (org_id, company_id, name, preferred) values (o, c, '담당자', '메일 후 통화') returning id into p;
  perform pg_temp.t_eq((select preferred from public.cro_crm_contacts where id = p), '메일 후 통화', '선호 연락 저장');
  perform pg_temp.t_eq(public.danchu_schema_version() >= 54, true, '판 54 이상');
end $$;
