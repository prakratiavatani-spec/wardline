-- 003: keep the live demo fresh without any secret key leaving Supabase.
--
-- The demo ward is built with times relative to "now", so it ages: a day later every
-- discharge looks 26 hours late. Now, when anyone signs in and the ward hasn't been
-- reset for 6 hours, the app hands over a freshly built ward and the database swaps it in.
--
-- Safety, in plain words:
--   - Any signed-in demo role may ask, but the database only says yes when the ward is
--     stale (last reset over 6 hours ago). Otherwise nothing happens.
--   - A lock means two people signing in at once can't both reset it.
--   - The charge nurse and manager can still reset any time from Settings (unchanged).

-- When was this ward last reset? (Every reset writes this line to the activity log.)
create or replace function ward_last_reset(w text) returns timestamptz
language sql stable security definer set search_path = public as $$
  select max(at) from activity_log where ward_id = w and what = 'Reset the demo data'
$$;

-- Same as before, plus: a stale ward may be refreshed by refresh_if_stale (below), whoever is signed in.
create or replace function reset_ward(payload jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  w text := case when auth.uid() is null then payload->>'ward_id' else my_ward() end;
  auto boolean := coalesce(current_setting('dischargeflow.autorefresh', true), '') = 'on';
  -- the same rows with ward_id set to this ward, whatever the payload said
  fix jsonb;
  tbl text;
begin
  if auth.uid() is not null and not auto and coalesce(my_role(), '') not in ('charge','manager') then
    raise exception 'Only the charge nurse or manager can reset the demo';
  end if;
  if w is null then raise exception 'No ward'; end if;
  perform set_config('dischargeflow.seeding', 'on', true);

  delete from handover_items where ward_id = w;
  delete from handovers where ward_id = w;
  delete from patients where ward_id = w;       -- tasks, medicines, doses, watch items go with them
  delete from activity_log where ward_id = w;
  delete from discharges where ward_id = w;     -- steps go with them

  insert into discharges select * from jsonb_populate_recordset(null::discharges,
    (select coalesce(jsonb_agg(x || jsonb_build_object('ward_id', w)), '[]') from jsonb_array_elements(payload->'discharges') x));
  insert into discharge_steps select * from jsonb_populate_recordset(null::discharge_steps, coalesce(payload->'discharge_steps', '[]'))
    where discharge_id in (select id from discharges where ward_id = w);

  foreach tbl in array array['patients','medicines','medicine_doses','tasks','watch_items','handovers','handover_items'] loop
    fix := (select coalesce(jsonb_agg(x || jsonb_build_object('ward_id', w)), '[]') from jsonb_array_elements(coalesce(payload->tbl, '[]')) x);
    execute format('insert into %I select * from jsonb_populate_recordset(null::%I, $1)', tbl, tbl) using fix;
  end loop;

  insert into activity_log (ward_id, discharge_id, patient_id, at, who, what, table_name)
  select w, x->>'discharge_id', x->>'patient_id', (x->>'at')::timestamptz, x->>'who', x->>'what', coalesce(x->>'table_name', 'demo')
  from jsonb_array_elements(coalesce(payload->'activity_log', '[]')) x;

  insert into activity_log (ward_id, who, what, table_name)
  values (w, case when auto then 'Wardline (demo refresh)' else my_name() end, 'Reset the demo data', 'wards');
  perform set_config('dischargeflow.seeding', 'off', true);
end $$;

revoke execute on function reset_ward(jsonb) from public, anon;
grant execute on function reset_ward(jsonb) to authenticated, service_role;

-- Swap in a fresh ward only if the current one is over 6 hours old. Returns true if it did.
create or replace function refresh_if_stale(payload jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  w text := my_ward();
  last timestamptz;
begin
  if auth.uid() is null or w is null then return false; end if;
  perform pg_advisory_xact_lock(hashtext('wardline-refresh-' || w));
  last := ward_last_reset(w);
  if last is not null and last > now() - interval '6 hours' then return false; end if;
  perform set_config('dischargeflow.autorefresh', 'on', true);
  perform reset_ward(payload);
  perform set_config('dischargeflow.autorefresh', 'off', true);
  return true;
end $$;

revoke execute on function refresh_if_stale(jsonb) from public, anon;
grant execute on function refresh_if_stale(jsonb) to authenticated;
revoke execute on function ward_last_reset(text) from public, anon;
grant execute on function ward_last_reset(text) to authenticated, service_role;
