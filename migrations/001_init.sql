-- QuickBucks schema, version 1. Applied by `npm run migrate` (scripts/migrate.js).
-- Every statement is safe to run twice, and the migrate script skips this file once
-- schema_version holds version 1.
--
-- What is here:
--   tables      cards, statements, review_rows, vendor_rules, ledger_rows, audit_log, schema_version
--   R19         the audit log refuses UPDATE, DELETE and TRUNCATE, for every role (triggers),
--               and the app's roles lose those rights too
--   L14         ledger_rows.amount_at_posting can't change once set; posted rows are never deleted
--   L8          row-level security on every table, with no policies
--   R11, D8     unique file hash per user; unique card and period for ready statements
--   L9          one function per multi-write action, called through rpc with the secret key:
--               qb_save_extraction, qb_answer_card, qb_post_review_row, qb_post_ready,
--               qb_edit_ledger_row, qb_void_ledger_row, qb_confirm_import, qb_discard_statement
--   storage     the private `statements` bucket
--
-- Errors from the functions: each refusal raises an exception whose message is the
-- contract's error code (for example 'not_found', 'row_is_void', 'has_posted_rows').
-- The route handler maps that code to the HTTP status and message in docs/api-contract.md.
-- vendor_key is always computed in JavaScript by vendorKey (lib/vendor-key.js) and stored;
-- the SQL never recomputes it.

-- ── Tables ─────────────────────────────────────────────────────────────────

create table if not exists public.schema_version (
  version    integer primary key,
  name       text not null,
  applied_at timestamptz not null default now()
);

create table if not exists public.cards (
  user_id               uuid not null references auth.users (id),
  last4                 text not null check (last4 ~ '^[0-9]{4}$'),
  finance_charge_answer text check (finance_charge_answer in ('yes', 'no')),
  answered_at           timestamptz,
  created_at            timestamptz not null default now(),
  primary key (user_id, last4)
);

create table if not exists public.statements (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references auth.users (id),
  file_name            text not null,
  file_hash            text not null,
  storage_path         text,
  status               text not null default 'uploaded'
                       check (status in ('uploaded', 'reading', 'ready', 'failed', 'discarded')),
  pages_total          integer,
  progress             jsonb,
  error                text,
  error_code           text check (error_code in ('reading_failed', 'duplicate_period', 'reading_interrupted')),
  attempt_id           uuid,
  attempt_started_at   timestamptz,
  issuer               text,
  card_last4           text,
  period_start         date,
  period_end           date,
  printed_summary      jsonb,   -- the figures the statement prints (R29); null fields are not printed
  statement_lines      jsonb,   -- transaction lines from the PDF's text layer (R31); null when it has none
  has_text_layer       boolean,
  unverified           boolean not null default false,  -- no summary and no text layer (D3)
  summary_confirmed_at timestamptz,                     -- "confirm import anyway"
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  foreign key (user_id, card_last4) references public.cards (user_id, last4)
);

-- R11: the same file once per user (discarded statements don't count), and one ready
-- statement per card and period (D8: backs the early duplicate check).
create unique index if not exists statements_user_file_hash
  on public.statements (user_id, file_hash) where status <> 'discarded';
create unique index if not exists statements_ready_card_period
  on public.statements (user_id, card_last4, period_start, period_end) where status = 'ready';
create index if not exists statements_user_created on public.statements (user_id, created_at desc);

create table if not exists public.review_rows (
  id                              uuid primary key default gen_random_uuid(),
  user_id                         uuid not null references auth.users (id),
  statement_id                    uuid not null references public.statements (id),
  statement_page                  integer,      -- statement_line.page; null for a hand row with no line
  statement_line_no               integer,      -- statement_line.line: the nth transaction on its page
  raw_description                 text,         -- statement_line.raw_description
  added_by_hand                   boolean not null default false,
  from_missed_line_id             text,
  date                            date not null,
  amount                          numeric(12, 2) not null,
  direction                       text not null check (direction in ('charge', 'credit')),
  statement_component             text not null
                                  check (statement_component in ('purchase', 'payment', 'credit', 'fee', 'interest')),
  vendor                          text not null,
  vendor_key                      text not null,
  category_id                     text check (category_id in (
                                    'advertising', 'parking_and_tolls', 'commissions_and_fees', 'contract_labor',
                                    'insurance_other_than_health', 'interest_other', 'legal_and_professional_services',
                                    'office_expense', 'rent_or_lease_equipment', 'rent_or_lease_other_business_property',
                                    'repairs_and_maintenance', 'supplies', 'taxes_and_licenses', 'travel',
                                    'deductible_meals', 'utilities', 'software_and_subscriptions',
                                    'education_and_training', 'dues_and_memberships', 'bank_and_card_fees',
                                    'books_and_publications')),
  category_source                 text check (category_source in ('RULE', 'MODEL', 'WAITING_ON_CARD')),
  category_changed_pending_choice boolean not null default false,
  rule_choice                     text check (rule_choice in ('update_rule', 'just_this_once', 'vendor_varies')),
  business_purpose                text not null default '',
  exclusion                       text check (exclusion in ('personal', 'transfer')),
  finance_charge                  boolean not null default false,
  finance_charge_kind             text check (finance_charge_kind in ('interest', 'fee')),
  differs_from_statement          boolean not null default false,
  original                        jsonb not null,  -- values as first read; never changed
  deleted_at                      timestamptz,     -- deleted in Review; listed in the statement's deleted_rows
  posted_at                       timestamptz,     -- posted; the ledger row points back here
  created_at                      timestamptz not null default now(),
  updated_at                      timestamptz not null default now(),
  check ((direction = 'charge' and amount >= 0) or (direction = 'credit' and amount <= 0))
);
create index if not exists review_rows_statement on public.review_rows (statement_id, statement_page, statement_line_no);
create index if not exists review_rows_user on public.review_rows (user_id);

create table if not exists public.vendor_rules (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id),
  vendor      text not null,
  vendor_key  text not null,
  category_id text check (category_id in (
                'advertising', 'parking_and_tolls', 'commissions_and_fees', 'contract_labor',
                'insurance_other_than_health', 'interest_other', 'legal_and_professional_services',
                'office_expense', 'rent_or_lease_equipment', 'rent_or_lease_other_business_property',
                'repairs_and_maintenance', 'supplies', 'taxes_and_licenses', 'travel',
                'deductible_meals', 'utilities', 'software_and_subscriptions',
                'education_and_training', 'dues_and_memberships', 'bank_and_card_fees',
                'books_and_publications')),
  varies      boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, vendor_key),
  check ((varies and category_id is null) or (not varies and category_id is not null))
);

-- statement_id, the statement line and statement_component are nullable so cash entry
-- can be added later without changing a column (decisions.md). The app sets them on
-- every row it posts.
create table if not exists public.ledger_rows (
  id                     uuid primary key default gen_random_uuid(),
  user_id                uuid not null references auth.users (id),
  source                 text not null default 'statement',
  statement_id           uuid references public.statements (id),
  review_row_id          uuid unique references public.review_rows (id),
  statement_page         integer,
  statement_line_no      integer,
  raw_description        text,
  added_by_hand          boolean not null default false,
  date                   date not null,
  amount                 numeric(12, 2) not null,
  direction              text not null check (direction in ('charge', 'credit')),
  statement_component    text check (statement_component in ('purchase', 'payment', 'credit', 'fee', 'interest')),
  vendor                 text not null,
  category_id            text not null check (category_id in (
                           'advertising', 'parking_and_tolls', 'commissions_and_fees', 'contract_labor',
                           'insurance_other_than_health', 'interest_other', 'legal_and_professional_services',
                           'office_expense', 'rent_or_lease_equipment', 'rent_or_lease_other_business_property',
                           'repairs_and_maintenance', 'supplies', 'taxes_and_licenses', 'travel',
                           'deductible_meals', 'utilities', 'software_and_subscriptions',
                           'education_and_training', 'dues_and_memberships', 'bank_and_card_fees',
                           'books_and_publications')),
  business_purpose       text not null check (btrim(business_purpose) <> ''),
  notes                  text,
  amount_at_posting      numeric(12, 2) not null,
  differs_from_statement boolean not null default false,
  void                   boolean not null default false,
  voided_at              timestamptz,
  posted_at              timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  check ((direction = 'charge' and amount >= 0) or (direction = 'credit' and amount <= 0))
);
create index if not exists ledger_rows_user_date on public.ledger_rows (user_id, date);
create index if not exists ledger_rows_statement on public.ledger_rows (statement_id);

create table if not exists public.audit_log (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id),
  created_at    timestamptz not null default now(),
  who           text not null,
  action        text not null,  -- 'edit', 'void', 'confirm_import' or 'discard_statement'
  ledger_row_id uuid references public.ledger_rows (id),
  statement_id  uuid references public.statements (id),
  field         text not null,
  old_value     text,
  new_value     text,
  reason        text not null check (btrim(reason) <> ''),
  details       jsonb
);
create index if not exists audit_log_user_created on public.audit_log (user_id, created_at desc);
create index if not exists audit_log_ledger_row on public.audit_log (ledger_row_id, created_at);
create index if not exists audit_log_statement on public.audit_log (statement_id, created_at);

-- ── R19: the audit log is append-only, enforced by the database ───────────

create or replace function public.audit_log_refuse_change()
returns trigger language plpgsql as $$
begin
  raise exception 'The audit log is append-only: % is refused.', tg_op using errcode = '42501';
end;
$$;

-- Row triggers refuse UPDATE and DELETE; a statement trigger refuses TRUNCATE,
-- which row triggers never see (S14). Triggers fire for every role.
create or replace trigger audit_log_no_update_or_delete
  before update or delete on public.audit_log
  for each row execute function public.audit_log_refuse_change();
create or replace trigger audit_log_no_truncate
  before truncate on public.audit_log
  for each statement execute function public.audit_log_refuse_change();

revoke update, delete, truncate on public.audit_log from public, anon, authenticated, service_role;

-- ── L14, R22: posted rows ──────────────────────────────────────────────────

create or replace function public.ledger_rows_guard()
returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Posted rows are never deleted. Void the row instead.' using errcode = '42501';
  end if;
  if old.amount_at_posting is distinct from new.amount_at_posting then
    raise exception 'amount_at_posting can''t change once it is set.' using errcode = '42501';
  end if;
  if old.statement_component is distinct from new.statement_component
     or old.statement_page is distinct from new.statement_page
     or old.statement_line_no is distinct from new.statement_line_no
     or old.raw_description is distinct from new.raw_description then
    raise exception 'A posted row''s statement component and statement line can''t change.' using errcode = '42501';
  end if;
  if old.void and not new.void then
    raise exception 'A void can''t be undone.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace trigger ledger_rows_guard
  before update or delete on public.ledger_rows
  for each row execute function public.ledger_rows_guard();

revoke delete, truncate on public.ledger_rows from public, anon, authenticated, service_role;

-- ── L8: row-level security on, no policies ─────────────────────────────────
-- The browser's publishable key can't read or write any table. The server uses the
-- secret key, which bypasses RLS, and filters every query by user_id itself.

alter table public.schema_version enable row level security;
alter table public.cards          enable row level security;
alter table public.statements     enable row level security;
alter table public.review_rows    enable row level security;
alter table public.vendor_rules   enable row level security;
alter table public.ledger_rows    enable row level security;
alter table public.audit_log      enable row level security;

revoke all on public.schema_version, public.cards, public.statements, public.review_rows,
              public.vendor_rules, public.ledger_rows, public.audit_log
  from anon, authenticated;

-- ── R29 in SQL, for the checks inside the posting and confirming functions ──
-- The same arithmetic as checkSummary in lib/extraction/checks.js, in integer cents.
-- p_rows: [{ "statement_component": ..., "amount": ... }]

create or replace function public.qb_summary_figures(p_printed jsonb, p_rows jsonb)
returns jsonb language plpgsql immutable set search_path = public, pg_temp as $$
declare
  v_count   integer;
  v_charges bigint;
  v_credits bigint;
  v_all     bigint;
  v_pc      bigint;
  v_pu      bigint;
  v_fi      bigint;
  figs      jsonb := '[]'::jsonb;
  s         bigint;
begin
  select count(*),
         coalesce(sum(c) filter (where c > 0), 0),
         coalesce(sum(c) filter (where c < 0), 0),
         coalesce(sum(c), 0),
         coalesce(sum(c) filter (where comp in ('payment', 'credit')), 0),
         coalesce(sum(c) filter (where comp = 'purchase'), 0),
         coalesce(sum(c) filter (where comp in ('fee', 'interest')), 0)
    into v_count, v_charges, v_credits, v_all, v_pc, v_pu, v_fi
    from (select r->>'statement_component' as comp,
                 round((r->>'amount')::numeric * 100)::bigint as c
            from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) r) x;

  if p_printed is null then
    return figs;
  end if;

  if jsonb_typeof(p_printed->'transaction_count') = 'number' then
    figs := figs || jsonb_build_array(jsonb_build_object(
      'name', 'transaction_count', 'label', 'Transactions',
      'statement', (p_printed->>'transaction_count')::integer, 'extracted', v_count,
      'difference', v_count - (p_printed->>'transaction_count')::integer));
  end if;
  if jsonb_typeof(p_printed->'total_charges') = 'number' then
    s := round(abs((p_printed->>'total_charges')::numeric) * 100);
    figs := figs || public.qb_money_figure('total_charges', 'Total charges', s, v_charges);
  end if;
  if jsonb_typeof(p_printed->'total_credits') = 'number' then
    s := -round(abs((p_printed->>'total_credits')::numeric) * 100);
    figs := figs || public.qb_money_figure('total_credits', 'Total credits', s, v_credits);
  end if;
  if jsonb_typeof(p_printed->'previous_balance') = 'number' and jsonb_typeof(p_printed->'new_balance') = 'number' then
    s := round((p_printed->>'new_balance')::numeric * 100);
    figs := figs || public.qb_money_figure('new_balance', 'Balance equation (new balance)', s,
                      round((p_printed->>'previous_balance')::numeric * 100)::bigint + v_all);
  end if;
  if jsonb_typeof(p_printed->'payments_and_credits_subtotal') = 'number' then
    s := -round(abs((p_printed->>'payments_and_credits_subtotal')::numeric) * 100);
    figs := figs || public.qb_money_figure('payments_and_credits_subtotal', 'Payments and credits subtotal', s, v_pc);
  end if;
  if jsonb_typeof(p_printed->'purchases_subtotal') = 'number' then
    s := round(abs((p_printed->>'purchases_subtotal')::numeric) * 100);
    figs := figs || public.qb_money_figure('purchases_subtotal', 'Purchases subtotal', s, v_pu);
  end if;
  if jsonb_typeof(p_printed->'fees_and_interest_subtotal') = 'number' then
    s := round((p_printed->>'fees_and_interest_subtotal')::numeric * 100);
    figs := figs || public.qb_money_figure('fees_and_interest_subtotal', 'Fees and interest subtotal', s, v_fi);
  end if;
  return figs;
end;
$$;

create or replace function public.qb_money_figure(p_name text, p_label text, p_statement bigint, p_extracted bigint)
returns jsonb language sql immutable as $$
  select jsonb_build_array(jsonb_build_object(
    'name', p_name, 'label', p_label,
    'statement', round(p_statement / 100.0, 2),
    'extracted', round(p_extracted / 100.0, 2),
    'difference', round((p_extracted - p_statement) / 100.0, 2)));
$$;

-- A statement's figures from its current rows: rows still in Review at their current
-- values, posted rows at amount_at_posting (void rows included). Deleted rows don't count.
create or replace function public.qb_statement_figures(p_statement_id uuid)
returns jsonb language sql stable set search_path = public, pg_temp as $$
  select public.qb_summary_figures(
    (select printed_summary from public.statements where id = p_statement_id),
    coalesce((
      select jsonb_agg(jsonb_build_object('statement_component', comp, 'amount', amt))
        from (
          select statement_component as comp, amount as amt
            from public.review_rows
           where statement_id = p_statement_id and deleted_at is null and posted_at is null
          union all
          select statement_component, amount_at_posting
            from public.ledger_rows
           where statement_id = p_statement_id
        ) x), '[]'::jsonb));
$$;

create or replace function public.qb_statement_mismatch(p_statement_id uuid)
returns boolean language sql stable set search_path = public, pg_temp as $$
  select exists (
    select 1 from jsonb_array_elements(public.qb_statement_figures(p_statement_id)) f
     where (f->>'difference')::numeric <> 0);
$$;

-- Why a Review row can't post (contract: ReviewRow.blocked_reasons), in contract order.
create or replace function public.qb_blocked_reasons(
  p_row public.review_rows, p_card_answer text, p_statement public.statements, p_mismatch boolean)
returns text[] language plpgsql immutable as $$
declare
  reasons text[] := '{}';
begin
  if btrim(coalesce(p_row.business_purpose, '')) = '' then reasons := array_append(reasons, 'no_business_purpose'); end if;
  if p_row.category_id is null then reasons := array_append(reasons, 'no_category'); end if;
  if p_row.exclusion is not null then reasons := array_append(reasons, 'excluded'); end if;
  if p_row.finance_charge and p_card_answer is null then reasons := array_append(reasons, 'waiting_on_card_question'); end if;
  if p_statement.summary_confirmed_at is null then
    if p_mismatch then reasons := array_append(reasons, 'statement_totals_mismatch'); end if;
    if p_statement.unverified then reasons := array_append(reasons, 'import_unverified'); end if;
  end if;
  return reasons;
end;
$$;

create or replace function public.qb_money_text(p numeric)
returns text language sql immutable as $$
  select to_char(p, 'FM999999999990.00');
$$;

-- ── The read's final save (L9, D8) ─────────────────────────────────────────
-- p_result: { issuer, card_last4, period_start, period_end, pages_total, printed_summary,
--             statement_lines, has_text_layer, unverified, progress,
--             rows: [{ page, line, raw_description, date, amount, direction, statement_component,
--                      vendor, vendor_key, category_id, category_source, exclusion,
--                      finance_charge, finance_charge_kind }] }
-- Returns { saved: true } or { saved: false, reason: 'stale_attempt' | 'duplicate_period' }.

create or replace function public.qb_save_extraction(
  p_user_id uuid, p_statement_id uuid, p_attempt_id uuid, p_result jsonb)
returns jsonb language plpgsql set search_path = public, pg_temp as $$
declare
  st       public.statements;
  v_last4  text := p_result->>'card_last4';
  v_answer text;
  r        jsonb;
  v_cat    text;
  v_source text;
  v_excl   text;
  v_other  public.statements;
begin
  select * into st from public.statements
   where id = p_statement_id and user_id = p_user_id for update;
  if not found then raise exception 'not_found'; end if;
  if st.attempt_id is distinct from p_attempt_id or st.status <> 'reading' then
    return jsonb_build_object('saved', false, 'reason', 'stale_attempt');
  end if;

  -- The card: created if new, then locked, and its answer read inside this transaction.
  insert into public.cards (user_id, last4) values (p_user_id, v_last4) on conflict do nothing;
  select finance_charge_answer into v_answer from public.cards
   where user_id = p_user_id and last4 = v_last4 for update;

  begin
    for r in select * from jsonb_array_elements(p_result->'rows') loop
      v_cat := r->>'category_id';
      v_source := r->>'category_source';
      v_excl := r->>'exclusion';
      if (r->>'finance_charge')::boolean then
        if v_answer = 'yes' then
          v_cat := case when r->>'finance_charge_kind' = 'interest' then 'interest_other' else 'bank_and_card_fees' end;
          v_source := 'RULE';
          v_excl := null;
        elsif v_answer = 'no' then
          v_cat := null; v_source := null; v_excl := 'personal';
        else
          v_cat := null; v_source := 'WAITING_ON_CARD';
        end if;
      end if;
      insert into public.review_rows (
        user_id, statement_id, statement_page, statement_line_no, raw_description, added_by_hand,
        date, amount, direction, statement_component, vendor, vendor_key, category_id, category_source,
        exclusion, finance_charge, finance_charge_kind, original)
      values (
        p_user_id, p_statement_id, (r->>'page')::integer, (r->>'line')::integer, r->>'raw_description', false,
        (r->>'date')::date, (r->>'amount')::numeric, r->>'direction', r->>'statement_component',
        r->>'vendor', r->>'vendor_key', v_cat, v_source, v_excl,
        (r->>'finance_charge')::boolean, r->>'finance_charge_kind',
        jsonb_build_object('date', r->>'date', 'amount', (r->>'amount')::numeric, 'direction', r->>'direction',
                           'vendor', r->>'vendor', 'category_id', v_cat));
    end loop;

    update public.statements set
      status = 'ready',
      issuer = p_result->>'issuer',
      card_last4 = v_last4,
      period_start = (p_result->>'period_start')::date,
      period_end = (p_result->>'period_end')::date,
      pages_total = coalesce((p_result->>'pages_total')::integer, pages_total),
      printed_summary = p_result->'printed_summary',
      statement_lines = p_result->'statement_lines',
      has_text_layer = (p_result->>'has_text_layer')::boolean,
      unverified = coalesce((p_result->>'unverified')::boolean, false),
      progress = coalesce(p_result->'progress', progress),
      error = null,
      error_code = null,
      updated_at = now()
    where id = p_statement_id;
  exception when unique_violation then
    -- Another ready statement already covers this card and period: this read's rows
    -- are rolled back with the block, and the record is kept as a failed duplicate (L17).
    select * into v_other from public.statements
     where user_id = p_user_id and status = 'ready' and card_last4 = v_last4
       and period_start = (p_result->>'period_start')::date and period_end = (p_result->>'period_end')::date
     limit 1;
    update public.statements set
      status = 'failed',
      error_code = 'duplicate_period',
      error = format('This statement was already imported (card ending %s, %s to %s).',
                     v_last4, p_result->>'period_start', p_result->>'period_end'),
      updated_at = now()
    where id = p_statement_id;
    return jsonb_build_object('saved', false, 'reason', 'duplicate_period', 'existing_statement_id', v_other.id);
  end;

  return jsonb_build_object('saved', true, 'card_answer', v_answer);
end;
$$;

-- ── The card's finance-charge answer (R36) ─────────────────────────────────
-- Takes the same lock on the card as the final save (D8).

create or replace function public.qb_answer_card(p_user_id uuid, p_last4 text, p_answer text)
returns jsonb language plpgsql set search_path = public, pg_temp as $$
declare
  c public.cards;
  n integer;
begin
  if p_answer is null or p_answer not in ('yes', 'no') then raise exception 'invalid_answer'; end if;
  select * into c from public.cards where user_id = p_user_id and last4 = p_last4 for update;
  if not found then raise exception 'not_found'; end if;
  if c.finance_charge_answer is not null then raise exception 'already_answered'; end if;

  update public.cards set finance_charge_answer = p_answer, answered_at = now()
   where user_id = p_user_id and last4 = p_last4;

  update public.review_rows rr set
    category_id = case when p_answer = 'yes'
                       then case when rr.finance_charge_kind = 'interest' then 'interest_other' else 'bank_and_card_fees' end
                       else null end,
    category_source = case when p_answer = 'yes' then 'RULE' else null end,
    exclusion = case when p_answer = 'yes' then rr.exclusion else 'personal' end,
    updated_at = now()
  from public.statements s
  where rr.statement_id = s.id and s.user_id = p_user_id and s.card_last4 = p_last4
    and rr.user_id = p_user_id and rr.finance_charge and rr.category_source = 'WAITING_ON_CARD'
    and rr.deleted_at is null and rr.posted_at is null;
  get diagnostics n = row_count;

  return jsonb_build_object('rows_updated', n);
end;
$$;

-- ── Posting (R5, R8, R10, R12; L9, D8) ─────────────────────────────────────
-- Locks the statement, rechecks the row and the totals inside the transaction.
-- Returns { posted: true, ledger_row_id } or { posted: false, blocked_reasons: [...] }.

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
    user_id, source, statement_id, review_row_id, statement_page, statement_line_no, raw_description,
    added_by_hand, date, amount, direction, statement_component, vendor, category_id, business_purpose,
    notes, amount_at_posting, differs_from_statement)
  values (
    p_user_id, 'statement', st.id, rr.id, rr.statement_page, rr.statement_line_no, rr.raw_description,
    rr.added_by_hand, rr.date, rr.amount, rr.direction, rr.statement_component, rr.vendor, rr.category_id,
    btrim(rr.business_purpose), null, rr.amount, rr.differs_from_statement)
  returning id into v_id;

  update public.review_rows set posted_at = now(), category_changed_pending_choice = false, updated_at = now()
   where id = rr.id;

  return jsonb_build_object('posted', true, 'ledger_row_id', v_id);
end;
$$;

-- Post every ready row (US-32), optionally for one statement.
-- Returns { posted, posted_row_ids, skipped: [{ review_row_id, blocked_reasons }] }.
create or replace function public.qb_post_ready(p_user_id uuid, p_statement_id uuid default null)
returns jsonb language plpgsql set search_path = public, pg_temp as $$
declare
  st      record;
  rr      record;
  res     jsonb;
  posted  jsonb := '[]'::jsonb;
  skipped jsonb := '[]'::jsonb;
begin
  for st in
    select id from public.statements
     where user_id = p_user_id and status = 'ready' and (p_statement_id is null or id = p_statement_id)
     order by created_at, id
       for update
  loop
    for rr in
      select id from public.review_rows
       where statement_id = st.id and user_id = p_user_id and deleted_at is null and posted_at is null
       order by statement_page nulls last, statement_line_no nulls last, created_at, id
    loop
      res := public.qb_post_review_row(p_user_id, rr.id);
      if (res->>'posted')::boolean then
        posted := posted || to_jsonb(res->>'ledger_row_id');
      else
        skipped := skipped || jsonb_build_array(jsonb_build_object('review_row_id', rr.id, 'blocked_reasons', res->'blocked_reasons'));
      end if;
    end loop;
  end loop;
  return jsonb_build_object('posted', jsonb_array_length(posted), 'posted_row_ids', posted, 'skipped', skipped);
end;
$$;

-- ── Ledger edit with its audit entries (R16-R18, R21; L9, D8) ──────────────
-- p_changes may hold: date, vendor, category_id, amount, direction, business_purpose, notes.
-- Locks the row and takes the old values from the locked copy. One entry per changed field.

create or replace function public.qb_edit_ledger_row(
  p_user_id uuid, p_who text, p_row_id uuid, p_changes jsonb, p_reason text)
returns jsonb language plpgsql set search_path = public, pg_temp as $$
declare
  lr         public.ledger_rows;
  v_date     date;
  v_vendor   text;
  v_cat      text;
  v_amount   numeric(12, 2);
  v_dir      text;
  v_purpose  text;
  v_notes    text;
  v_reason   text := btrim(coalesce(p_reason, ''));
  n          integer := 0;
begin
  if v_reason = '' then raise exception 'reason_required'; end if;
  select * into lr from public.ledger_rows where id = p_row_id and user_id = p_user_id for update;
  if not found then raise exception 'not_found'; end if;
  if lr.void then raise exception 'row_is_void'; end if;

  v_date := coalesce((p_changes->>'date')::date, lr.date);
  v_vendor := case when p_changes ? 'vendor' then btrim(p_changes->>'vendor') else lr.vendor end;
  v_cat := case when p_changes ? 'category_id' then p_changes->>'category_id' else lr.category_id end;
  v_amount := case when p_changes ? 'amount' then round((p_changes->>'amount')::numeric, 2) else lr.amount end;
  v_dir := case
             when p_changes ? 'direction' then p_changes->>'direction'
             when p_changes ? 'amount' then case when v_amount < 0 then 'credit' else 'charge' end
             else lr.direction end;
  v_purpose := case when p_changes ? 'business_purpose' then btrim(coalesce(p_changes->>'business_purpose', '')) else lr.business_purpose end;
  v_notes := case when p_changes ? 'notes' then nullif(p_changes->>'notes', '') else lr.notes end;

  if v_cat is null or v_cat not in (
      'advertising', 'parking_and_tolls', 'commissions_and_fees', 'contract_labor',
      'insurance_other_than_health', 'interest_other', 'legal_and_professional_services',
      'office_expense', 'rent_or_lease_equipment', 'rent_or_lease_other_business_property',
      'repairs_and_maintenance', 'supplies', 'taxes_and_licenses', 'travel',
      'deductible_meals', 'utilities', 'software_and_subscriptions',
      'education_and_training', 'dues_and_memberships', 'bank_and_card_fees',
      'books_and_publications') then
    raise exception 'invalid_category';
  end if;
  if v_purpose = '' then raise exception 'business_purpose_required'; end if;
  if v_vendor is null or v_vendor = '' then raise exception 'invalid_vendor'; end if;
  if not ((v_dir = 'charge' and v_amount >= 0) or (v_dir = 'credit' and v_amount <= 0)) then
    raise exception 'sign_mismatch';
  end if;

  -- One entry per field whose value actually changes, compared after normalising.
  if v_date is distinct from lr.date then
    insert into public.audit_log (user_id, who, action, ledger_row_id, field, old_value, new_value, reason)
    values (p_user_id, p_who, 'edit', lr.id, 'date', to_char(lr.date, 'YYYY-MM-DD'), to_char(v_date, 'YYYY-MM-DD'), v_reason);
    n := n + 1;
  end if;
  if v_vendor is distinct from lr.vendor then
    insert into public.audit_log (user_id, who, action, ledger_row_id, field, old_value, new_value, reason)
    values (p_user_id, p_who, 'edit', lr.id, 'vendor', lr.vendor, v_vendor, v_reason);
    n := n + 1;
  end if;
  if v_cat is distinct from lr.category_id then
    insert into public.audit_log (user_id, who, action, ledger_row_id, field, old_value, new_value, reason)
    values (p_user_id, p_who, 'edit', lr.id, 'category_id', lr.category_id, v_cat, v_reason);
    n := n + 1;
  end if;
  if v_amount is distinct from lr.amount then
    insert into public.audit_log (user_id, who, action, ledger_row_id, field, old_value, new_value, reason)
    values (p_user_id, p_who, 'edit', lr.id, 'amount', public.qb_money_text(lr.amount), public.qb_money_text(v_amount), v_reason);
    n := n + 1;
  end if;
  if v_dir is distinct from lr.direction then
    insert into public.audit_log (user_id, who, action, ledger_row_id, field, old_value, new_value, reason)
    values (p_user_id, p_who, 'edit', lr.id, 'direction', lr.direction, v_dir, v_reason);
    n := n + 1;
  end if;
  if v_purpose is distinct from lr.business_purpose then
    insert into public.audit_log (user_id, who, action, ledger_row_id, field, old_value, new_value, reason)
    values (p_user_id, p_who, 'edit', lr.id, 'business_purpose', lr.business_purpose, v_purpose, v_reason);
    n := n + 1;
  end if;
  if v_notes is distinct from lr.notes then
    insert into public.audit_log (user_id, who, action, ledger_row_id, field, old_value, new_value, reason)
    values (p_user_id, p_who, 'edit', lr.id, 'notes', lr.notes, v_notes, v_reason);
    n := n + 1;
  end if;

  if n = 0 then raise exception 'no_changes'; end if;

  update public.ledger_rows set
    date = v_date, vendor = v_vendor, category_id = v_cat, amount = v_amount, direction = v_dir,
    business_purpose = v_purpose, notes = v_notes,
    differs_from_statement = differs_from_statement or (v_amount is distinct from lr.amount),
    updated_at = now()
  where id = lr.id;

  return jsonb_build_object('ledger_row_id', lr.id, 'entries_written', n);
end;
$$;

-- ── Void (R22) ─────────────────────────────────────────────────────────────

create or replace function public.qb_void_ledger_row(p_user_id uuid, p_who text, p_row_id uuid, p_reason text)
returns jsonb language plpgsql set search_path = public, pg_temp as $$
declare
  lr       public.ledger_rows;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if v_reason = '' then raise exception 'reason_required'; end if;
  select * into lr from public.ledger_rows where id = p_row_id and user_id = p_user_id for update;
  if not found then raise exception 'not_found'; end if;
  if lr.void then raise exception 'already_void'; end if;

  update public.ledger_rows set void = true, voided_at = now(), updated_at = now() where id = lr.id;
  insert into public.audit_log (user_id, who, action, ledger_row_id, field, old_value, new_value, reason)
  values (p_user_id, p_who, 'void', lr.id, 'void', 'false', 'true', v_reason);
  return jsonb_build_object('ledger_row_id', lr.id);
end;
$$;

-- ── Confirm import anyway (R29, the note under R30; S2) ────────────────────

create or replace function public.qb_confirm_import(p_user_id uuid, p_who text, p_statement_id uuid, p_reason text)
returns jsonb language plpgsql set search_path = public, pg_temp as $$
declare
  st       public.statements;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_figs   jsonb;
  v_diff   jsonb;
  v_old    text;
  v_detail jsonb;
begin
  if v_reason = '' then raise exception 'reason_required'; end if;
  select * into st from public.statements where id = p_statement_id and user_id = p_user_id for update;
  if not found or st.status <> 'ready' then raise exception 'not_found'; end if;
  if st.summary_confirmed_at is not null then raise exception 'nothing_to_confirm'; end if;

  v_figs := public.qb_statement_figures(st.id);
  select coalesce(jsonb_agg(f), '[]'::jsonb) into v_diff
    from jsonb_array_elements(v_figs) f where (f->>'difference')::numeric <> 0;

  if st.unverified then
    v_old := 'unverified';
    v_detail := jsonb_build_object('summary_status', 'no_summary', 'lines_status', 'could_not_run');
  elsif jsonb_array_length(v_diff) > 0 then
    v_old := 'mismatch';
    v_detail := jsonb_build_object('figures', v_diff);
  else
    raise exception 'nothing_to_confirm';
  end if;

  insert into public.audit_log (user_id, who, action, statement_id, field, old_value, new_value, reason, details)
  values (p_user_id, p_who, 'confirm_import', st.id, 'summary_check', v_old, 'confirmed_anyway', v_reason, v_detail);
  update public.statements set summary_confirmed_at = now(), updated_at = now() where id = st.id;
  return jsonb_build_object('statement_id', st.id, 'old_value', v_old);
end;
$$;

-- ── Discard a statement with nothing posted (the note under R11, US-43) ────

create or replace function public.qb_discard_statement(p_user_id uuid, p_who text, p_statement_id uuid, p_reason text)
returns jsonb language plpgsql set search_path = public, pg_temp as $$
declare
  st       public.statements;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_old    text;
begin
  if v_reason = '' then raise exception 'reason_required'; end if;
  select * into st from public.statements where id = p_statement_id and user_id = p_user_id for update;
  if not found then raise exception 'not_found'; end if;
  if st.status = 'discarded' then raise exception 'already_discarded'; end if;
  if st.status = 'reading' then
    if st.attempt_started_at > now() - interval '10 minutes' then raise exception 'reading_in_progress'; end if;
    -- A read older than 10 minutes counts as failed (L10).
    update public.statements set status = 'failed', error_code = 'reading_interrupted',
           error = 'Reading was interrupted. Try again.', updated_at = now()
     where id = st.id;
    st.status := 'failed';
  end if;
  if exists (select 1 from public.ledger_rows where statement_id = st.id) then
    raise exception 'has_posted_rows';
  end if;

  v_old := st.status;
  update public.statements set status = 'discarded', updated_at = now() where id = st.id;
  insert into public.audit_log (user_id, who, action, statement_id, field, old_value, new_value, reason)
  values (p_user_id, p_who, 'discard_statement', st.id, 'status', v_old, 'discarded', v_reason);
  return jsonb_build_object('statement_id', st.id, 'old_value', v_old);
end;
$$;

-- Only the server (the secret key's service_role) may call these.
revoke execute on function
  public.qb_summary_figures(jsonb, jsonb),
  public.qb_money_figure(text, text, bigint, bigint),
  public.qb_statement_figures(uuid),
  public.qb_statement_mismatch(uuid),
  public.qb_blocked_reasons(public.review_rows, text, public.statements, boolean),
  public.qb_money_text(numeric),
  public.qb_save_extraction(uuid, uuid, uuid, jsonb),
  public.qb_answer_card(uuid, text, text),
  public.qb_post_review_row(uuid, uuid),
  public.qb_post_ready(uuid, uuid),
  public.qb_edit_ledger_row(uuid, text, uuid, jsonb, text),
  public.qb_void_ledger_row(uuid, text, uuid, text),
  public.qb_confirm_import(uuid, text, uuid, text),
  public.qb_discard_statement(uuid, text, uuid, text),
  public.audit_log_refuse_change(),
  public.ledger_rows_guard()
from public, anon, authenticated;

grant execute on function
  public.qb_summary_figures(jsonb, jsonb),
  public.qb_money_figure(text, text, bigint, bigint),
  public.qb_statement_figures(uuid),
  public.qb_statement_mismatch(uuid),
  public.qb_blocked_reasons(public.review_rows, text, public.statements, boolean),
  public.qb_money_text(numeric),
  public.qb_save_extraction(uuid, uuid, uuid, jsonb),
  public.qb_answer_card(uuid, text, text),
  public.qb_post_review_row(uuid, uuid),
  public.qb_post_ready(uuid, uuid),
  public.qb_edit_ledger_row(uuid, text, uuid, jsonb, text),
  public.qb_void_ledger_row(uuid, text, uuid, text),
  public.qb_confirm_import(uuid, text, uuid, text),
  public.qb_discard_statement(uuid, text, uuid, text)
to service_role;

-- ── Storage: the private bucket for statement PDFs ─────────────────────────

insert into storage.buckets (id, name, public)
values ('statements', 'statements', false)
on conflict (id) do nothing;

-- ── Version ────────────────────────────────────────────────────────────────

insert into public.schema_version (version, name) values (1, '001_init') on conflict (version) do nothing;

notify pgrst, 'reload schema';
