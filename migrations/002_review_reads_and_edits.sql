-- QuickBucks schema, version 2. Applied by `npm run migrate` (scripts/migrate.js),
-- which skips this file once schema_version holds version 2. Additive only: every
-- function here is `create or replace`, and no table or column changes.
--
-- What is here:
--   qb_blocked_reasons      replaced: an excluded row reports `excluded` and leaves out
--                           `no_business_purpose` and `no_category` (docs/api-contract.md,
--                           the two `["excluded"]` examples). The other reasons are unchanged.
--                           Posting and post-ready call this function, so they pick it up too.
--   qb_review_rows_blocked  new: blocked_reasons for a set of Review rows, so every read of
--                           a row uses the same rule as posting (one source of truth).
--   qb_update_review_row    new: PATCH /api/review-rows/{id}. A category change with a rule
--                           choice writes the row and the vendor rule, so it is one function
--                           (L9), with the row locked.

-- ── Why a Review row can't post, in contract order ─────────────────────────
create or replace function public.qb_blocked_reasons(
  p_row public.review_rows, p_card_answer text, p_statement public.statements, p_mismatch boolean)
returns text[] language plpgsql immutable as $$
declare
  reasons text[] := '{}';
begin
  if p_row.exclusion is not null then
    -- An excluded row never posts, so asking for a purpose or a category would mislead.
    reasons := array_append(reasons, 'excluded');
  else
    if btrim(coalesce(p_row.business_purpose, '')) = '' then reasons := array_append(reasons, 'no_business_purpose'); end if;
    if p_row.category_id is null then reasons := array_append(reasons, 'no_category'); end if;
  end if;
  if p_row.finance_charge and p_card_answer is null then reasons := array_append(reasons, 'waiting_on_card_question'); end if;
  if p_statement.summary_confirmed_at is null then
    if p_mismatch then reasons := array_append(reasons, 'statement_totals_mismatch'); end if;
    if p_statement.unverified then reasons := array_append(reasons, 'import_unverified'); end if;
  end if;
  return reasons;
end;
$$;

-- ── blocked_reasons for the rows a read returns ────────────────────────────
create or replace function public.qb_review_rows_blocked(p_user_id uuid, p_row_ids uuid[])
returns table (id uuid, blocked_reasons text[])
language sql stable set search_path = public, pg_temp as $$
  with sts as (
    select s as srow, s.id as sid, c.finance_charge_answer as answer,
           public.qb_statement_mismatch(s.id) as mismatch
      from public.statements s
      left join public.cards c on c.user_id = s.user_id and c.last4 = s.card_last4
     where s.user_id = p_user_id
       and s.id in (select r.statement_id from public.review_rows r
                     where r.user_id = p_user_id and r.id = any(p_row_ids))
  )
  select rr.id, public.qb_blocked_reasons(rr, sts.answer, sts.srow, sts.mismatch)
    from public.review_rows rr
    join sts on sts.sid = rr.statement_id
   where rr.user_id = p_user_id and rr.id = any(p_row_ids);
$$;

-- ── Edit a Review row (R4, R5, R6, R10, R21; L9) ───────────────────────────
-- p_changes may hold: vendor (with vendor_key, computed by vendorKey in JS), category_id,
-- rule_choice, amount, direction, date, business_purpose, exclusion. The route validates
-- the values first; this function applies them with the row locked. No audit entry (R7).
create or replace function public.qb_update_review_row(p_user_id uuid, p_row_id uuid, p_changes jsonb)
returns jsonb language plpgsql set search_path = public, pg_temp as $$
declare
  rr          public.review_rows;
  v_status    text;
  v_vendor    text;
  v_key       text;
  v_cat       text;
  v_amount    numeric(12, 2);
  v_dir       text;
  v_choice    text := p_changes->>'rule_choice';
  v_source    text;
  v_pending   boolean;
  v_stored    text;
  v_changed   boolean;
begin
  select * into rr from public.review_rows where id = p_row_id and user_id = p_user_id for update;
  if not found or rr.deleted_at is not null or rr.posted_at is not null then raise exception 'not_found'; end if;
  select status into v_status from public.statements where id = rr.statement_id and user_id = p_user_id;
  if v_status is distinct from 'ready' then raise exception 'not_found'; end if;

  v_vendor := case when p_changes ? 'vendor' then btrim(p_changes->>'vendor') else rr.vendor end;
  v_key    := case when p_changes ? 'vendor' then p_changes->>'vendor_key' else rr.vendor_key end;
  v_cat    := case when p_changes ? 'category_id' then p_changes->>'category_id' else rr.category_id end;
  v_amount := case when p_changes ? 'amount' then round((p_changes->>'amount')::numeric, 2) else rr.amount end;
  v_dir    := case
                when p_changes ? 'direction' then p_changes->>'direction'
                when p_changes ? 'amount' then case when v_amount < 0 then 'credit' else 'charge' end
                else rr.direction end;
  if not ((v_dir = 'charge' and v_amount >= 0) or (v_dir = 'credit' and v_amount <= 0)) then
    raise exception 'sign_mismatch';
  end if;

  v_changed := v_cat is distinct from rr.category_id;
  v_source  := rr.category_source;
  v_pending := rr.category_changed_pending_choice;
  v_stored  := rr.rule_choice;

  if rr.finance_charge then
    -- The R36 note on R8 and R10: only this row changes; no rule, the card's answer stays.
    if v_choice is not null then raise exception 'rule_choice_not_allowed'; end if;
    if v_changed then v_source := null; v_pending := false; end if;
  elsif v_choice is null then
    -- A hand change with no choice yet: settled at posting, or by a later PATCH (R10, D2).
    if v_changed then v_source := null; v_pending := true; v_stored := null; end if;
  else
    if not (v_changed or rr.category_changed_pending_choice or rr.rule_choice is not null) then
      raise exception 'no_category_change';
    end if;
    if v_choice = 'update_rule' then
      if v_cat is null then raise exception 'invalid_category'; end if;
      insert into public.vendor_rules (user_id, vendor, vendor_key, category_id, varies)
      values (p_user_id, v_vendor, v_key, v_cat, false)
      on conflict (user_id, vendor_key) do update
        set vendor = excluded.vendor, category_id = excluded.category_id, varies = false, updated_at = now();
      v_source := 'RULE';
    elsif v_choice = 'just_this_once' then
      v_source := null;
    elsif v_choice = 'vendor_varies' then
      insert into public.vendor_rules (user_id, vendor, vendor_key, category_id, varies)
      values (p_user_id, v_vendor, v_key, null, true)
      on conflict (user_id, vendor_key) do update
        set vendor = excluded.vendor, category_id = null, varies = true, updated_at = now();
      v_source := null;
    else
      raise exception 'invalid_row';
    end if;
    v_pending := false;
    v_stored := v_choice;
  end if;

  update public.review_rows set
    vendor = v_vendor,
    vendor_key = v_key,
    category_id = v_cat,
    category_source = v_source,
    category_changed_pending_choice = v_pending,
    rule_choice = v_stored,
    amount = v_amount,
    direction = v_dir,
    differs_from_statement = differs_from_statement or (v_amount is distinct from rr.amount),
    date = case when p_changes ? 'date' then (p_changes->>'date')::date else date end,
    business_purpose = case when p_changes ? 'business_purpose' then coalesce(p_changes->>'business_purpose', '') else business_purpose end,
    exclusion = case when p_changes ? 'exclusion' then p_changes->>'exclusion' else exclusion end,
    updated_at = now()
  where id = rr.id;

  return jsonb_build_object('id', rr.id);
end;
$$;

-- Only the server (the secret key's service_role) may call these.
revoke execute on function
  public.qb_blocked_reasons(public.review_rows, text, public.statements, boolean),
  public.qb_review_rows_blocked(uuid, uuid[]),
  public.qb_update_review_row(uuid, uuid, jsonb)
from public, anon, authenticated;

grant execute on function
  public.qb_blocked_reasons(public.review_rows, text, public.statements, boolean),
  public.qb_review_rows_blocked(uuid, uuid[]),
  public.qb_update_review_row(uuid, uuid, jsonb)
to service_role;

insert into public.schema_version (version, name) values (2, '002_review_reads_and_edits') on conflict (version) do nothing;

notify pgrst, 'reload schema';
