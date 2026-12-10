-- 견적서 툴 표 (0027, 견적서 툴 기능 명세서 v0.2): 표준 시험 확장·단가표·계산 규칙의 제약,
-- 견적서는 초안으로만 만들고, 발송한 판과 그 행은 고칠 수 없으며 상태는 수정본·만료로만 바뀐다.

create or replace function pg_temp.try(p_sql text) returns text
language plpgsql as $$
begin
  execute p_sql;
  return 'none';
exception when others then
  return sqlerrm;
end $$;

-- 1) 스키마 판과 표준 시험·단가표·계산 규칙
do $$
declare
  o uuid := pg_temp.t_org('견적툴A');
  c uuid;
  r record;
begin
  perform pg_temp.t_eq(public.danchu_schema_version(), 27, '스키마 판 27');

  insert into public.cro_catalog (org_id, item_key, category, item, quote_class, std_price, nonglp_price, price_parts, endpoints, detail)
  values (o, '반복투여독성::랫드 4주', '반복투여독성', '랫드 4주', 'tox', 120000000, 100000000,
          '[{"key":"qa","label":"QA 점검","amount":8000000}]', '[{"key":"histo","label":"조직병리","on":true}]', '세부 설명')
  returning id into c;
  perform pg_temp.t_eq((select std_price_glp from public.cro_catalog where id = c), true, '표준 가격 기본은 GLP 기준');
  perform pg_temp.t_assert(pg_temp.try(format('update public.cro_catalog set quote_class = %L where id = %L', 'safety', c)) like '%cro_catalog_quote_class_check%', '없는 분류 거절');
  perform pg_temp.t_assert(pg_temp.try(format('update public.cro_catalog set std_price = -1 where id = %L', c)) like '%cro_catalog_std_price_check%', '음수 표준 가격 거절');
  perform pg_temp.t_assert(pg_temp.try(format('update public.cro_catalog set price_parts = %L where id = %L', '{}', c)) like '%cro_catalog_quote_json_check%', '가격 구성은 배열');
  perform pg_temp.t_eq(pg_temp.try(format('update public.cro_catalog set quote_class = null where id = %L', c)), 'none', '분류는 비울 수 있다 (category 로 정함)');

  insert into public.cro_price_table (org_id, quote_class, key, label, unit, amount)
  values (o, 'tox', 'group_rat4w', '시험군 추가 (랫드 4주)', '군', 18000000);
  perform pg_temp.t_assert(pg_temp.try(format($q$insert into public.cro_price_table (org_id, quote_class, key, label, unit, amount) values (%L, 'tox', 'group_rat4w', 'x', '군', 1)$q$, o)) like '%duplicate key%', '단가표 키는 기관 안에서 하나');
  perform pg_temp.t_assert(pg_temp.try(format($q$insert into public.cro_price_table (org_id, quote_class, key, label, unit, amount) values (%L, 'tox', 'neg', 'x', '군', -5)$q$, o)) like '%check%', '음수 단가 거절');
  perform pg_temp.t_assert(pg_temp.try(format($q$insert into public.cro_price_table (org_id, quote_class, key, label, unit, amount, cost_part) values (%L, 'pd', 'pd1', 'x', '마리', 1, 'cost_x')$q$, o)) like '%check%', '없는 비용 구분 거절');
  perform pg_temp.t_eq(pg_temp.try(format($q$insert into public.cro_price_table (org_id, quote_class, key, label, unit, amount, cost_part) values (%L, 'pd', 'pd_behavior', '행동평가 1종', '마리', 300000, 'cost_eval')$q$, o)), 'none', 'PD 단가는 비용 구분에 쌓는다');

  insert into public.cro_pricing_rules (org_id) values (o);
  select * into r from public.cro_pricing_rules where org_id = o;
  perform pg_temp.t_eq(r.nonglp_method, 'rate', '비GLP 기본 방식');
  perform pg_temp.t_eq(r.round_unit, 1::bigint, '기본은 절사 없음');
  perform pg_temp.t_eq(r.vat_rate, 0.1::numeric, 'VAT 10%');
  perform pg_temp.t_assert(r.pay_terms is null and r.valid_days is null, '결제 조건·유효기간 기본값은 비어 있다');
  perform pg_temp.t_assert(pg_temp.try(format('update public.cro_pricing_rules set nonglp_method = %L where org_id = %L', 'mixed', o)) like '%check%', '없는 비GLP 방식 거절');
  perform pg_temp.t_assert(pg_temp.try(format('update public.cro_pricing_rules set nonglp_rate = 1 where org_id = %L', o)) like '%check%', '정률 차감 100% 거절');
  perform pg_temp.t_assert(pg_temp.try(format('update public.cro_pricing_rules set round_mode = %L where org_id = %L', 'half', o)) like '%check%', '없는 절사 방식 거절');
  perform pg_temp.t_eq(pg_temp.try(format($q$update public.cro_pricing_rules set nonglp_method = 'items', nonglp_deduct_keys = '{qa,archive}', adjust = '{"other":0.1}', discount_limit = 0.1, round_unit = 1000000, round_at = 'line' where org_id = %L$q$, o)), 'none', '규칙 바꾸기');
end $$;

-- 2) 견적서: 초안으로만 만들고, 발송한 판은 고칠 수 없다
do $$
declare
  o uuid := pg_temp.t_org('견적툴B');
  rq uuid := pg_temp.t_rfq('T-QDOC-1');
  inv uuid := pg_temp.t_invite(rq, o);
  d uuid;
  d2 uuid;
  l uuid;
begin
  perform pg_temp.t_assert(pg_temp.try(format($q$insert into public.cro_quote_docs (org_id, status) values (%L, 'sent')$q$, o)) like 'quote_draft_first%', '발송 상태로 바로 만들 수 없다');

  insert into public.cro_quote_docs (org_id, doc_no, rfq_id, invite_id, client) values (o, 'Q-1', rq, inv, '{"company":"의뢰사"}') returning id into d;
  insert into public.cro_quote_doc_lines (doc_id, name, quote_class, want_glp, changes, amount, steps)
  values (d, '랫드 4주', 'tox', false, '[{"key":"group_rat4w","qty":1}]', 112000000, '[{"label":"표준 가격","delta":120000000,"after":120000000}]')
  returning id into l;
  perform pg_temp.t_assert(pg_temp.try(format('update public.cro_quote_doc_lines set discount = 2 where id = %L', l)) like '%check%', '할인율은 0~1');
  update public.cro_quote_doc_lines set amount = 111000000 where id = l;
  update public.cro_quote_docs set total = 111000000, subtotal = 111000000, vat = 11100000 where id = d;

  update public.cro_quote_docs set status = 'sent' where id = d;
  perform pg_temp.t_assert((select sent_at is not null from public.cro_quote_docs where id = d), '발송 시각을 채운다');

  perform pg_temp.t_assert(pg_temp.try(format('update public.cro_quote_docs set total = 1 where id = %L', d)) like 'quote_sent%', '발송한 판 금액 수정 거절');
  perform pg_temp.t_assert(pg_temp.try(format($q$update public.cro_quote_docs set client = '{}' where id = %L$q$, d)) like 'quote_sent%', '발송한 판 의뢰자 정보 수정 거절');
  perform pg_temp.t_assert(pg_temp.try(format('update public.cro_quote_docs set status = %L where id = %L', 'draft', d)) like 'quote_sent%', '발송한 판을 초안으로 되돌리기 거절');
  perform pg_temp.t_assert(pg_temp.try(format('update public.cro_quote_doc_lines set amount = 1 where id = %L', l)) like 'quote_sent%', '발송한 판 행 수정 거절');
  perform pg_temp.t_assert(pg_temp.try(format('delete from public.cro_quote_doc_lines where id = %L', l)) like 'quote_sent%', '발송한 판 행 삭제 거절');
  perform pg_temp.t_assert(pg_temp.try(format($q$insert into public.cro_quote_doc_lines (doc_id, name, quote_class) values (%L, 'x', 'pk')$q$, d)) like 'quote_sent%', '발송한 판 행 추가 거절');

  -- 새 판: 이전 판을 수정본으로 바꾸고 새 초안을 만든다
  insert into public.cro_quote_docs (org_id, doc_no, version, parent_id, rfq_id, invite_id) values (o, 'Q-1', 2, d, rq, inv) returning id into d2;
  perform pg_temp.t_assert(pg_temp.try(format($q$insert into public.cro_quote_docs (org_id, doc_no, version, parent_id) values (%L, 'Q-1', 3, %L)$q$, o, d)) like '%duplicate key%', '한 판의 다음 판은 하나');
  perform pg_temp.t_eq(pg_temp.try(format('update public.cro_quote_docs set status = %L where id = %L', 'revised', d)), 'none', '발송 → 수정본');
  perform pg_temp.t_assert(pg_temp.try(format('update public.cro_quote_docs set status = %L where id = %L', 'expired', d)) like 'quote_sent%', '수정본은 상태를 더 바꾸지 않는다');
  insert into public.cro_quote_doc_lines (doc_id, name, quote_class) values (d2, '랫드 4주', 'tox');
  update public.cro_quote_docs set status = 'sent' where id = d2;
  perform pg_temp.t_eq(pg_temp.try(format('update public.cro_quote_docs set status = %L where id = %L', 'expired', d2)), 'none', '발송 → 만료');

  -- 요청이 지워지면 발송한 판의 rfq_id·invite_id 는 비워진다 (막지 않는다)
  delete from public.rfq_requests where id = rq;
  perform pg_temp.t_assert((select rfq_id is null and invite_id is null from public.cro_quote_docs where id = d), '요청을 지우면 연결만 비운다');
  -- 발송한 판을 지우면 행도 함께 지워진다 (기관 삭제의 연쇄 삭제)
  delete from public.cro_quote_docs where id = d2;
  perform pg_temp.t_eq((select count(*)::int from public.cro_quote_doc_lines where doc_id = d2), 0, '판을 지우면 행도 지운다');
  delete from public.cro_orgs where id = o;
  perform pg_temp.t_eq((select count(*)::int from public.cro_quote_docs where org_id = o), 0, '기관을 지우면 견적서도 지운다');
end $$;
