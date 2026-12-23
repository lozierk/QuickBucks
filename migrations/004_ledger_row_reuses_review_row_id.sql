-- QuickBucks schema, version 4. Applied by `npm run migrate` (scripts/migrate.js),
-- which skips this file once schema_version holds version 4. Additive only.
--
-- What is here:
--   qb_post_review_row  replaced with one change: the ledger row it inserts takes its
--                       Review row's id (id = rr.id), so a posted row keeps one id from
--                       Review to Ledger. ledger_rows.review_row_id is unique and this
--                       function is the only insert into ledger_rows, so the id can't
--                       repeat. qb_post_ready posts through this function and inherits it.
--                       Rows posted before version 4 keep their ids; none are rewritten.

create or replace function public.qb_post_review_row(p_user_id uuid, p_row_id uuid)
returns jsonb language plpgsql set search_path = public, pg_temp as $$
declare
  rr        public.review_rows;
  st        public.statements;
  v_answer  text;
  v_reasons text[];
  v_rule    public.vendor_rules;
  v_has     boolean;
  v_choice  text;
  v_id      uuid;
begin
  select * into rr from public.review_rows where id = p_row_id and user_id = p_user_id;
  if not found then raise exception 'not_found'; end if;

  select * into st from public.statements
   where id = rr.statement_id and user_id = p_user_id for update;
  if not found or st.status <> 'ready' then raise exception 'not_found'; end if;

  select * into rr from public.review_rows where id = p_row_id for update;
  if rr.deleted_at is not null or rr.posted_at is not null then raise exception 'not_found'; end if;

  select finance_charge_answer into v_answer from public.cards
   where user_id = p_user_id and last4 = st.card_last4;

  v_reasons := public.qb_blocked_reasons(rr, v_answer, st, public.qb_statement_mismatch(st.id));
  if cardinality(v_reasons) > 0 then
    return jsonb_build_object('posted', false, 'blocked_reasons', to_jsonb(v_reasons));
  end if;

  -- Vendor rules. Finance charges never touch them (the R36 note on R8 and R10).
  if not rr.finance_charge then
    select * into v_rule from public.vendor_rules
     where user_id = p_user_id and vendor_key = rr.vendor_key for update;
    v_has := found;
    v_choice := rr.rule_choice;
    if rr.category_changed_pending_choice and v_choice is null then
      -- Posting without choosing counts as Update rule, except for a Varies vendor (R10).
      v_choice := case when v_has and v_rule.varies then 'just_this_once' else 'update_rule' end;
      if v_choice = 'update_rule' then
        insert into public.vendor_rules (user_id, vendor, vendor_key, category_id, varies)
        values (p_user_id, rr.vendor, rr.vendor_key, rr.category_id, false)
        on conflict (user_id, vendor_key) do update
          set vendor = excluded.vendor, category_id = excluded.category_id, varies = false, updated_at = now();
        v_has := true;
      end if;
    end if;
    -- R8: a vendor with no rule, not Varies, gets one from the posted category,
    -- unless the user chose Just this once (D2).
    if not v_has and v_choice is distinct from 'just_this_once' then
      insert into public.vendor_rules (user_id, vendor, vendor_key, category_id, varies)
      values (p_user_id, rr.vendor, rr.vendor_key, rr.category_id, false)
      on conflict (user_id, vendor_key) do nothing;
    end if;
  end if;

  insert into public.ledger_rows (
    id, user_id, source, statement_id, review_row_id, statement_page, statement_line_no, raw_description,
    added_by_hand, date, amount, direction, statement_component, vendor, category_id, business_purpose,
    notes, amount_at_posting, differs_from_statement)
  values (
    rr.id, p_user_id, 'statement', st.id, rr.id, rr.statement_page, rr.statement_line_no, rr.raw_description,
    rr.added_by_hand, rr.date, rr.amount, rr.direction, rr.statement_component, rr.vendor, rr.category_id,
    btrim(rr.business_purpose), null, rr.amount, rr.differs_from_statement)
  returning id into v_id;

  update public.review_rows set posted_at = now(), category_changed_pending_choice = false, updated_at = now()
   where id = rr.id;

  return jsonb_build_object('posted', true, 'ledger_row_id', v_id);
end;
$$;

-- create or replace keeps the existing privileges; re-stated here as 001 sets them.
revoke execute on function public.qb_post_review_row(uuid, uuid) from public, anon, authenticated;
grant execute on function public.qb_post_review_row(uuid, uuid) to service_role;

insert into public.schema_version (version, name) values (4, '004_ledger_row_reuses_review_row_id') on conflict (version) do nothing;

notify pgrst, 'reload schema';
