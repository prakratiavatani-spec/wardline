-- Wardline (formerly DischargeFlow) · M8b · the shared database for discharges.
-- Paste this whole file into Supabase → SQL Editor → Run. Safe to run again.
-- Synthetic data only. No real patient information is ever entered.
--
-- In plain words:
--   wards            one ward and its settings (targets, normal step times)
--   staff            one row per login, with their role
--   discharges       one row per discharge
--   discharge_steps  the 8 steps of each discharge
--   activity_log     every change, written automatically: who, what, old value, new value, when
--   demo_template    the starting demo, with times stored as "minutes before now"
-- Handover tables (patients, tasks, medicines…) arrive with M9 in their own file.

-- ── Tables ────────────────────────────────────────────────────────────────

create table if not exists wards (
  id          text primary key,
  name        text not null,
  target_min  int  not null default 180,
  thresholds  jsonb not null
);

create table if not exists staff (
  user_id  uuid primary key references auth.users on delete cascade,
  ward_id  text not null references wards,
  name     text not null,              -- the name that signs the activity log
  role     text not null check (role in ('staff','charge','billing','tpa','pharmacy','summary','manager'))
);

create table if not exists discharges (
  id            text primary key,
  ward_id       text not null references wards,
  bed           int  not null,
  patient_id    text not null,
  age           int  not null default 0,
  payer_type    text not null,
  insurer       text not null,
  num_medicines int  not null default 0,
  has_returns   boolean not null default false,
  advised_at    timestamptz not null,
  created_by    text
);

create table if not exists discharge_steps (
  discharge_id text not null references discharges on delete cascade,
  step_id      text not null,
  position     int  not null,          -- 0 to 7, keeps the steps in order
  name         text not null,
  owner_role   text not null,
  owner        text,
  status       text not null check (status in ('not_started','in_progress','waiting','done','not_needed')),
  started_at   timestamptz,
  completed_at timestamptz,
  note         text not null default '',
  primary key (discharge_id, step_id)
);

create table if not exists activity_log (
  id           bigint generated always as identity primary key,
  ward_id      text not null,
  discharge_id text references discharges on delete cascade,
  at           timestamptz not null default now(),
  who          text not null,
  what         text not null,          -- a short sentence for people
  table_name   text not null,
  old_value    jsonb,
  new_value    jsonb
);
create index if not exists activity_log_discharge on activity_log (discharge_id, at desc);
create index if not exists activity_log_ward on activity_log (ward_id, at desc);

create table if not exists demo_template (
  ward_id text primary key references wards,
  data    jsonb not null                -- the contents of app/src/data/today.json
);

-- ── Who is asking? ────────────────────────────────────────────────────────

-- The signed-in person's staff row fields. "security definer" lets these read the staff
-- table without tripping over its own permission rules.
create or replace function my_role() returns text language sql stable security definer set search_path = public as
  $$ select role from staff where user_id = auth.uid() $$;
create or replace function my_ward() returns text language sql stable security definer set search_path = public as
  $$ select ward_id from staff where user_id = auth.uid() $$;
create or replace function my_name() returns text language sql stable security definer set search_path = public as
  $$ select coalesce((select name from staff where user_id = auth.uid()), 'System') $$;

-- Which step owner role each desk login may update. Nurses may update any step.
create or replace function can_edit_step(step_owner_role text) returns boolean language sql stable as $$
  select case my_role()
    when 'charge'   then true
    when 'staff'    then true
    when 'billing'  then step_owner_role = 'Billing desk'
    when 'tpa'      then step_owner_role = 'TPA desk'
    when 'pharmacy' then step_owner_role = 'Pharmacy'
    when 'summary'  then step_owner_role = 'Summary executive'
    else false                         -- manager: read only
  end
$$;

-- ── Permissions (row-level security) ──────────────────────────────────────
-- Everyone signed in sees their own ward. Changes depend on role.

alter table wards           enable row level security;
alter table staff           enable row level security;
alter table discharges      enable row level security;
alter table discharge_steps enable row level security;
alter table activity_log    enable row level security;
alter table demo_template   enable row level security;  -- no policies: only the server can touch it

drop policy if exists "read own ward" on wards;
create policy "read own ward" on wards for select to authenticated using (id = my_ward());
drop policy if exists "charge and manager change settings" on wards;
create policy "charge and manager change settings" on wards for update to authenticated
  using (id = my_ward() and my_role() in ('charge','manager'));

drop policy if exists "read ward staff" on staff;
create policy "read ward staff" on staff for select to authenticated using (ward_id = my_ward());

drop policy if exists "read ward discharges" on discharges;
create policy "read ward discharges" on discharges for select to authenticated using (ward_id = my_ward());
drop policy if exists "nurses start discharges" on discharges;
create policy "nurses start discharges" on discharges for insert to authenticated
  with check (ward_id = my_ward() and my_role() in ('charge','staff'));

drop policy if exists "read ward steps" on discharge_steps;
create policy "read ward steps" on discharge_steps for select to authenticated
  using (exists (select 1 from discharges d where d.id = discharge_id and d.ward_id = my_ward()));
drop policy if exists "nurses add steps" on discharge_steps;
create policy "nurses add steps" on discharge_steps for insert to authenticated
  with check (my_role() in ('charge','staff') and exists (select 1 from discharges d where d.id = discharge_id and d.ward_id = my_ward()));
drop policy if exists "update steps by role" on discharge_steps;
create policy "update steps by role" on discharge_steps for update to authenticated
  using (can_edit_step(owner_role) and exists (select 1 from discharges d where d.id = discharge_id and d.ward_id = my_ward()));

drop policy if exists "read ward activity" on activity_log;
create policy "read ward activity" on activity_log for select to authenticated using (ward_id = my_ward());
-- No insert policy: only the triggers below write to the log, so nobody can fake an entry.

-- ── Activity log, written automatically ───────────────────────────────────

create or replace function log_step_change() returns trigger language plpgsql security definer set search_path = public as $$
declare
  ward text;
  words text;
begin
  select ward_id into ward from discharges where id = new.discharge_id;
  if tg_op = 'INSERT' then
    return new;                         -- new discharges are logged once, by log_discharge_insert
  end if;
  if new.status is distinct from old.status then
    words := format(E'Changed \u201C%s\u201D to %s', new.name, replace(new.status, '_', ' '));
  elsif new.owner is distinct from old.owner then
    words := case when new.owner is null then format(E'Unassigned \u201C%s\u201D', new.name)
                  else format(E'Assigned \u201C%s\u201D to %s', new.name, new.owner) end;
  elsif new.note is distinct from old.note then
    words := case when new.note = '' then format(E'Cleared note on \u201C%s\u201D', new.name)
                  else format(E'Note on \u201C%s\u201D: %s', new.name, new.note) end;
  else
    return new;                         -- nothing a person would notice
  end if;
  insert into activity_log (ward_id, discharge_id, who, what, table_name, old_value, new_value)
  values (ward, new.discharge_id, my_name(), words, 'discharge_steps', to_jsonb(old), to_jsonb(new));
  return new;
end $$;

drop trigger if exists step_changed on discharge_steps;
create trigger step_changed after update on discharge_steps for each row execute function log_step_change();

create or replace function log_discharge_insert() returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- The demo reset writes its own back-dated history, so skip it here.
  if current_setting('dischargeflow.seeding', true) = 'on' then return new; end if;
  insert into activity_log (ward_id, discharge_id, who, what, table_name, new_value)
  values (new.ward_id, new.id, my_name(), format('Started discharge for bed %s', new.bed), 'discharges', to_jsonb(new));
  return new;
end $$;

drop trigger if exists discharge_started on discharges;
create trigger discharge_started after insert on discharges for each row execute function log_discharge_insert();

create or replace function log_ward_change() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into activity_log (ward_id, who, what, table_name, old_value, new_value)
  values (new.id, my_name(), 'Changed ward settings', 'wards', to_jsonb(old), to_jsonb(new));
  return new;
end $$;

drop trigger if exists ward_changed on wards;
create trigger ward_changed after update on wards for each row execute function log_ward_change();

-- ── Reset demo data ───────────────────────────────────────────────────────
-- Rebuilds today's discharges from demo_template, pinned to the current time,
-- so the timers look live. Charge nurse and manager can run it from Settings.

create or replace function reset_demo(target_ward text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  -- People can only reset their own ward; only the seed script can name one.
  w   text := case when auth.uid() is null then target_ward else my_ward() end;
  t   jsonb;
  d   jsonb;
  s   jsonb;
  pos int;
  base timestamptz := now();
begin
  -- Signed-in people need the right role; the seed script (service key, no person) may always run it.
  if auth.uid() is not null and coalesce(my_role(), '') not in ('charge','manager') then
    raise exception 'Only the charge nurse or manager can reset the demo';
  end if;
  select data into t from demo_template where ward_id = w;
  if t is null then raise exception 'No demo template for ward %', w; end if;

  perform set_config('dischargeflow.seeding', 'on', true);
  delete from activity_log where ward_id = w;
  delete from discharges where ward_id = w;

  for d in select * from jsonb_array_elements(t->'discharges') loop
    insert into discharges (id, ward_id, bed, patient_id, age, payer_type, insurer, num_medicines, has_returns, advised_at)
    values (d->>'id', w, (d->>'bed')::int, d->>'patientId', (d->>'age')::int, d->>'payerType', d->>'insurer',
            (d->>'numMedicines')::int, (d->>'hasReturns')::boolean,
            base + make_interval(secs => (d->>'advisedMin')::numeric * 60));

    insert into activity_log (ward_id, discharge_id, at, who, what, table_name)
    values (w, d->>'id', base + make_interval(secs => (d->>'advisedMin')::numeric * 60),
            coalesce(d->'steps'->0->>'owner', 'Doctor'), 'Advised discharge', 'discharges');

    pos := 0;
    for s in select * from jsonb_array_elements(d->'steps') loop
      insert into discharge_steps (discharge_id, step_id, position, name, owner_role, owner, status, started_at, completed_at, note)
      values (d->>'id', s->>'id', pos, s->>'name', s->>'ownerRole', s->>'owner', s->>'status',
              base + make_interval(secs => (s->>'startedMin')::numeric * 60),
              base + make_interval(secs => (s->>'completedMin')::numeric * 60),
              coalesce(s->>'note', ''));
      -- A believable history, rebuilt from the step times (same as the offline demo).
      if pos > 0 and s->>'startedMin' is not null and s->>'owner' is not null then
        insert into activity_log (ward_id, discharge_id, at, who, what, table_name)
        values (w, d->>'id', base + make_interval(secs => (s->>'startedMin')::numeric * 60), s->>'owner',
                format(E'Started \u201C%s\u201D', s->>'name'), 'discharge_steps');
      end if;
      if pos > 0 and s->>'status' = 'waiting' and s->>'startedMin' is not null then
        insert into activity_log (ward_id, discharge_id, at, who, what, table_name)
        values (w, d->>'id', base + make_interval(secs => (s->>'startedMin')::numeric * 60 + 300),
                coalesce(s->>'owner', s->>'ownerRole'), format(E'Marked \u201C%s\u201D as waiting', s->>'name'), 'discharge_steps');
      end if;
      if pos > 0 and s->>'completedMin' is not null then
        insert into activity_log (ward_id, discharge_id, at, who, what, table_name)
        values (w, d->>'id', base + make_interval(secs => (s->>'completedMin')::numeric * 60),
                coalesce(s->>'owner', s->>'ownerRole'), format(E'Completed \u201C%s\u201D', s->>'name'), 'discharge_steps');
      end if;
      pos := pos + 1;
    end loop;
  end loop;

  insert into activity_log (ward_id, who, what, table_name) values (w, my_name(), 'Reset the demo data', 'wards');
  perform set_config('dischargeflow.seeding', 'off', true);
end $$;

revoke execute on function reset_demo(text) from public, anon;
grant execute on function reset_demo(text) to authenticated, service_role;

-- ── Who can reach the tables at all ───────────────────────────────────────
-- Written out so this works whichever "Data API" options were picked when the project was made.
-- Signed-in people only (never anonymous visitors); the row rules above still decide what they see.

revoke all on wards, staff, discharges, discharge_steps, activity_log, demo_template from anon;
grant select, update         on wards           to authenticated;
grant select                 on staff           to authenticated;
grant select, insert         on discharges      to authenticated;
grant select, insert, update on discharge_steps to authenticated;
grant select                 on activity_log    to authenticated;
grant all on wards, staff, discharges, discharge_steps, activity_log, demo_template to service_role;
grant usage on schema public to authenticated, service_role;

-- ── Live updates ──────────────────────────────────────────────────────────
-- Tell Supabase Realtime to broadcast changes to these tables.

do $$
declare tbl text;
begin
  foreach tbl in array array['wards','discharges','discharge_steps','activity_log'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = tbl) then
      execute format('alter publication supabase_realtime add table %I', tbl);
    end if;
  end loop;
end $$;
