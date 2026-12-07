-- Wardline · M9 · shift handover: patients, tasks, medicines, watch items, handovers.
-- Applied with:  npm run db -- 002_handover.sql  (preview)  then add --apply.
-- Safe to run again. Synthetic data only.
--
-- In plain words:
--   patients        one card per patient (babies have mother_id set)
--   tasks           to-dos with due time and owner; baby checklist items are tasks too
--   medicines       what the doctor ordered (name, route, times). Read only in the app.
--   medicine_doses  each scheduled dose; nurses tick "Given" (who + when)
--   watch_items     "BP every 4 hrs"; a repeat timer makes it come due again
--   handovers       one per shift change: who to whom, started, completed, warnings
--   handover_items  per patient per handover: ready, acknowledged, critical items ticked
-- Every change is logged automatically (who, what, old value, new value, when).

alter table wards add column if not exists shifts jsonb;
alter table activity_log add column if not exists patient_id text;
create index if not exists activity_log_patient on activity_log (patient_id, at desc);

create table if not exists patients (
  id            text primary key,
  ward_id       text not null references wards,
  bed           text not null,
  patient_id    text not null,
  age_sex       text not null default '',
  story         text not null default '',
  diagnosis     text not null default '',
  condition     text not null check (condition in ('stable','watch','critical')),
  concern       text not null default '',
  if_then       jsonb not null default '[]',
  flags         jsonb not null default '[]',
  allergy       text not null default '',
  doctor        text not null default '',
  paediatrician text not null default '',
  escalation    jsonb not null default '[]',
  family        text not null default '',
  notes         text not null default '',
  discharge_id  text references discharges on delete set null,
  mother_id     text references patients on delete cascade,
  born_at       timestamptz,
  change_note   text
);

create table if not exists tasks (
  id          text primary key,
  ward_id     text not null references wards,
  patient_id  text not null references patients on delete cascade,
  text        text not null,
  kind        text not null default 'task' check (kind in ('task','doctor_review','baby_check')),
  due_at      timestamptz,
  owner       text,
  status      text not null default 'open' check (status in ('open','done')),
  created_by  text not null,
  created_at  timestamptz not null default now(),
  done_at     timestamptz,
  done_by     text,
  change_note text
);

create table if not exists medicines (
  id          text primary key,
  ward_id     text not null references wards,
  patient_id  text not null references patients on delete cascade,
  name        text not null,
  route       text not null default '',
  times       jsonb not null default '[]',
  change_note text
);

create table if not exists medicine_doses (
  id          text primary key,
  ward_id     text not null references wards,
  medicine_id text not null references medicines on delete cascade,
  patient_id  text not null references patients on delete cascade,
  due_at      timestamptz not null,
  given_at    timestamptz,
  given_by    text,
  change_note text
);

create table if not exists watch_items (
  id           text primary key,
  ward_id      text not null references wards,
  patient_id   text not null references patients on delete cascade,
  label        text not null,
  every_hours  numeric,
  last_done_at timestamptz,
  last_done_by text,
  change_note  text
);

create table if not exists handovers (
  id               text primary key,      -- "2026-12-07-evening": the shift handing over
  ward_id          text not null references wards,
  shift            text not null check (shift in ('morning','evening','night')),
  outgoing         text not null,
  incoming         text not null,
  started_at       timestamptz,
  completed_at     timestamptz,
  warnings         int not null default 0,
  critical_items   int not null default 0,
  unacked_critical int not null default 0,
  change_note      text
);

create table if not exists handover_items (
  handover_id   text not null references handovers on delete cascade,
  patient_id    text not null references patients on delete cascade,
  ward_id       text not null references wards,
  ready_at      timestamptz,
  ready_by      text,
  warnings      jsonb not null default '[]',
  ack_at        timestamptz,
  ack_by        text,
  critical_acks jsonb not null default '{}',
  change_note   text,
  primary key (handover_id, patient_id)
);

-- ── Permissions ───────────────────────────────────────────────────────────
-- Everyone signed in reads their own ward. Only nurses change clinical things;
-- desks (billing, TPA, pharmacy, summary) and the manager can read but not edit.

do $$
declare tbl text;
begin
  foreach tbl in array array['patients','tasks','medicines','medicine_doses','watch_items','handovers','handover_items'] loop
    execute format('alter table %I enable row level security', tbl);
    execute format('drop policy if exists "read own ward" on %I', tbl);
    execute format('create policy "read own ward" on %I for select to authenticated using (ward_id = my_ward())', tbl);
    if tbl <> 'medicines' then
      execute format('drop policy if exists "nurses add" on %I', tbl);
      execute format('create policy "nurses add" on %I for insert to authenticated with check (ward_id = my_ward() and my_role() in (''charge'',''staff''))', tbl);
      execute format('drop policy if exists "nurses change" on %I', tbl);
      execute format('create policy "nurses change" on %I for update to authenticated using (ward_id = my_ward() and my_role() in (''charge'',''staff'')) with check (ward_id = my_ward())', tbl);
    end if;
    execute format('revoke all on %I from anon', tbl);
    execute format('grant select on %I to authenticated', tbl);
    if tbl <> 'medicines' then execute format('grant insert, update on %I to authenticated', tbl); end if;
    execute format('grant all on %I to service_role', tbl);
  end loop;
end $$;

-- ── Activity log, written automatically ───────────────────────────────────
-- The app puts a short sentence in change_note ("Gave Inj. Ceftriaxone 1 g (bed 2)").
-- The database fills in who (from the login, so nobody can sign as someone else),
-- when, and the old and new values.

create or replace function log_ward_row() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if current_setting('dischargeflow.seeding', true) = 'on' then return new; end if;
  insert into activity_log (ward_id, patient_id, who, what, table_name, old_value, new_value)
  values (new.ward_id, to_jsonb(new)->>'patient_id' , my_name(),
          coalesce(new.change_note, 'Updated ' || tg_table_name), tg_table_name,
          case when tg_op = 'UPDATE' then to_jsonb(old) - 'change_note' end, to_jsonb(new) - 'change_note');
  return new;
end $$;

do $$
declare tbl text;
begin
  foreach tbl in array array['patients','tasks','medicine_doses','watch_items','handovers','handover_items'] loop
    execute format('drop trigger if exists ward_row_changed on %I', tbl);
    execute format('create trigger ward_row_changed after insert or update on %I for each row execute function log_ward_row()', tbl);
  end loop;
end $$;

-- Patients' own id is in "id", not "patient_id", so fix the log row for that table.
create or replace function log_patient_row() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if current_setting('dischargeflow.seeding', true) = 'on' then return new; end if;
  insert into activity_log (ward_id, patient_id, who, what, table_name, old_value, new_value)
  values (new.ward_id, new.id, my_name(), coalesce(new.change_note, 'Updated patient card'), 'patients',
          case when tg_op = 'UPDATE' then to_jsonb(old) - 'change_note' end, to_jsonb(new) - 'change_note');
  return new;
end $$;
drop trigger if exists ward_row_changed on patients;
create trigger ward_row_changed after insert or update on patients for each row execute function log_patient_row();

-- ── Mother and baby leave together ────────────────────────────────────────
-- The gate pass can't be marked done while the baby still has open checklist items.

create or replace function check_baby_before_gatepass() returns trigger language plpgsql security definer set search_path = public as $$
declare open_items int;
begin
  if new.step_id = 'gatepass' and new.status = 'done' and old.status is distinct from 'done' then
    select count(*) into open_items
    from patients mother
    join patients baby on baby.mother_id = mother.id
    join tasks t on t.patient_id = baby.id and t.kind = 'baby_check' and t.status = 'open'
    where mother.discharge_id = new.discharge_id;
    if open_items > 0 then
      raise exception 'The baby still has % open checklist item(s). Both must be complete before the gate pass.', open_items;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists baby_before_gatepass on discharge_steps;
create trigger baby_before_gatepass before update on discharge_steps for each row execute function check_baby_before_gatepass();

-- ── Reset demo data ───────────────────────────────────────────────────────
-- The app builds a fresh demo ward (pinned to now and the current shift) and hands it here.
-- This clears the ward and loads it in one go. Charge nurse, manager, or the seed script only.
-- ward_id is always forced to the caller's own ward.

create or replace function reset_ward(payload jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  w text := case when auth.uid() is null then payload->>'ward_id' else my_ward() end;
  -- the same rows with ward_id set to this ward, whatever the payload said
  fix jsonb;
  tbl text;
begin
  if auth.uid() is not null and coalesce(my_role(), '') not in ('charge','manager') then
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

  insert into activity_log (ward_id, who, what, table_name) values (w, my_name(), 'Reset the demo data', 'wards');
  perform set_config('dischargeflow.seeding', 'off', true);
end $$;

revoke execute on function reset_ward(jsonb) from public, anon;
grant execute on function reset_ward(jsonb) to authenticated, service_role;

-- ── Live updates ──────────────────────────────────────────────────────────

do $$
declare tbl text;
begin
  foreach tbl in array array['patients','tasks','medicine_doses','watch_items','handovers','handover_items'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = tbl) then
      execute format('alter publication supabase_realtime add table %I', tbl);
    end if;
  end loop;
end $$;
