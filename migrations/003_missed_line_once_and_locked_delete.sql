-- QuickBucks schema, version 3. Applied by `npm run migrate` (scripts/migrate.js),
-- which skips this file once schema_version holds version 3. Additive only.
--
-- What is here:
--   review_rows_missed_line_once  a missed line can be repaired once: at most one live
--                                 (not deleted) row per statement per from_missed_line_id.
--                                 Backs the route's own check when two requests arrive together.
--   qb_delete_review_row          DELETE /api/review-rows/{id}. Takes the statement lock that
--                                 posting and post-all take, so a delete can't slip between
--                                 a post's check and its write (docs/api-contract.md, D8).

create unique index if not exists review_rows_missed_line_once
  on public.review_rows (statement_id, from_missed_line_id)
  where from_missed_line_id is not null and deleted_at is null;

create or replace function public.qb_delete_review_row(p_user_id uuid, p_row_id uuid)
returns jsonb language plpgsql set search_path = public, pg_temp as $$
declare
  v_statement_id uuid;
  st             public.statements;
  rr             public.review_rows;
begin
  select statement_id into v_statement_id from public.review_rows where id = p_row_id and user_id = p_user_id;
  if not found then raise exception 'not_found'; end if;

  -- Statement first, then the row: the same order as qb_post_review_row.
  select * into st from public.statements where id = v_statement_id and user_id = p_user_id for update;
  if not found or st.status <> 'ready' then raise exception 'not_found'; end if;

  select * into rr from public.review_rows where id = p_row_id and user_id = p_user_id for update;
  if rr.deleted_at is not null or rr.posted_at is not null then raise exception 'not_found'; end if;

  update public.review_rows set deleted_at = now(), updated_at = now() where id = rr.id;
  return jsonb_build_object('id', rr.id);
end;
$$;

revoke execute on function public.qb_delete_review_row(uuid, uuid) from public, anon, authenticated;
grant execute on function public.qb_delete_review_row(uuid, uuid) to service_role;

insert into public.schema_version (version, name) values (3, '003_missed_line_once_and_locked_delete') on conflict (version) do nothing;

notify pgrst, 'reload schema';
