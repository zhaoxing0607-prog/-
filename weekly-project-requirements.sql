-- Exécuter dans le SQL Editor Supabase après supabase-schema.sql.
begin;

create table if not exists public.toolmanager_weekly_requirements (
  project_id text primary key,
  deadline date,
  quantity bigint check (quantity between 0 and 9007199254740991),
  project_amount_cents bigint check (project_amount_cents between 0 and 99999999999)
);

alter table public.toolmanager_weekly_requirements enable row level security;
revoke all on public.toolmanager_weekly_requirements from public, anon, authenticated;
grant select on public.toolmanager_weekly_requirements to authenticated;

drop policy if exists "active members read weekly requirements" on public.toolmanager_weekly_requirements;
create policy "active members read weekly requirements"
on public.toolmanager_weekly_requirements for select to authenticated
using (exists (
  select 1 from public.toolmanager_members
  where user_id = (select auth.uid()) and active
));

create or replace function public.toolmanager_save_weekly_requirements(
  p_project_id text, p_deadline date, p_quantity bigint, p_project_amount_cents bigint
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  caller_role text;
  caller_name text;
  lead_name text;
begin
  select role, lower(btrim(display_name)) into caller_role, caller_name
  from public.toolmanager_members
  where user_id = caller and active;
  if not found then
    raise exception 'Compte non autorisé.' using errcode = '42501';
  end if;

  select lower(btrim(project.value->>'projectLead')) into lead_name
  from public.toolmanager_state as workspace
  cross join lateral jsonb_array_elements(workspace.data->'weeklyTrackingProjects') as project(value)
  where workspace.workspace_key = 'expedit' and project.value->>'id' = p_project_id
  for share of workspace;
  if not found then
    raise exception 'Ce projet est introuvable.' using errcode = 'P0002';
  end if;

  if caller_role <> 'admin' and (
    coalesce(caller_name, '') = ''
    or caller_name is distinct from lead_name
    or (select count(*) from public.toolmanager_members where active and lower(btrim(display_name)) = caller_name) <> 1
  ) then
    raise exception 'Seul le chef de ce projet ou un administrateur peut modifier ces exigences.'
      using errcode = '42501';
  end if;

  insert into public.toolmanager_weekly_requirements
    (project_id, deadline, quantity, project_amount_cents)
  values (p_project_id, p_deadline, p_quantity, p_project_amount_cents)
  on conflict (project_id) do update set
    deadline = excluded.deadline,
    quantity = excluded.quantity,
    project_amount_cents = excluded.project_amount_cents;
end;
$$;

revoke all on function public.toolmanager_save_weekly_requirements(text, date, bigint, bigint) from public, anon, authenticated;
grant execute on function public.toolmanager_save_weekly_requirements(text, date, bigint, bigint) to authenticated;

create table if not exists public.toolmanager_weekly_production_actual (
  project_id text primary key,
  quantity bigint not null check (quantity between 0 and 9007199254740991),
  recorded_at timestamptz not null
);

alter table public.toolmanager_weekly_production_actual enable row level security;
revoke all on public.toolmanager_weekly_production_actual from public, anon, authenticated;
grant select on public.toolmanager_weekly_production_actual to authenticated;

drop policy if exists "active members read actual production" on public.toolmanager_weekly_production_actual;
create policy "active members read actual production"
on public.toolmanager_weekly_production_actual for select to authenticated
using (exists (
  select 1 from public.toolmanager_members
  where user_id = (select auth.uid()) and active
));

create table if not exists public.toolmanager_weekly_production_readings (
  id bigint generated always as identity primary key,
  project_id text not null,
  quantity bigint not null check (quantity between 0 and 9007199254740991),
  recorded_at timestamptz not null
);

alter table public.toolmanager_weekly_production_readings
  add column if not exists reference text not null default '' check (char_length(reference) <= 120);

create unique index if not exists weekly_production_readings_reference_key
on public.toolmanager_weekly_production_readings (project_id, recorded_at, quantity, reference);

-- Remplacer l’ancienne unicité afin d’accepter deux références le même jour.
do $$
declare
  legacy_constraint name;
begin
  select c.conname into legacy_constraint
  from pg_catalog.pg_constraint c
  where c.conrelid = 'public.toolmanager_weekly_production_readings'::regclass
    and c.contype = 'u'
    and array(
      select a.attname from unnest(c.conkey) with ordinality as k(attnum, ordinality)
      join pg_catalog.pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
      order by k.ordinality
    ) = array['project_id', 'recorded_at', 'quantity']::name[];
  if found then
    execute format('alter table public.toolmanager_weekly_production_readings drop constraint %I', legacy_constraint);
  end if;
end;
$$;

create index if not exists weekly_production_readings_recent_idx
on public.toolmanager_weekly_production_readings (project_id, recorded_at desc, id desc);

alter table public.toolmanager_weekly_production_readings enable row level security;
revoke all on public.toolmanager_weekly_production_readings from public, anon, authenticated;
grant select on public.toolmanager_weekly_production_readings to authenticated;

drop policy if exists "active members read production history" on public.toolmanager_weekly_production_readings;
create policy "active members read production history"
on public.toolmanager_weekly_production_readings for select to authenticated
using (exists (
  select 1 from public.toolmanager_members
  where user_id = (select auth.uid()) and active
));

insert into public.toolmanager_weekly_production_readings (project_id, quantity, recorded_at)
select actual.project_id, actual.quantity, actual.recorded_at
from public.toolmanager_weekly_production_actual actual
where not exists (
  select 1 from public.toolmanager_weekly_production_readings reading
  where reading.project_id = actual.project_id and reading.quantity = actual.quantity
    and reading.recorded_at = actual.recorded_at
)
on conflict (project_id, recorded_at, quantity, reference) do nothing;

create or replace function public.toolmanager_authorize_weekly_production(p_project_id text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  caller_role text;
  caller_name text;
  pilot_name text;
begin
  select role, lower(btrim(display_name)) into caller_role, caller_name
  from public.toolmanager_members
  where user_id = auth.uid() and active;
  if not found or coalesce(caller_name, '') = ''
    or (select count(*) from public.toolmanager_members where active and lower(btrim(display_name)) = caller_name) <> 1
  then
    raise exception 'Compte non autorisé.' using errcode = '42501';
  end if;

  select lower(btrim(project.value->>'pilot')) into pilot_name
  from public.toolmanager_state as workspace
  cross join lateral jsonb_array_elements(workspace.data->'weeklyTrackingProjects') as project(value)
  where workspace.workspace_key = 'expedit' and project.value->>'id' = p_project_id
  for share of workspace;
  if not found then
    raise exception 'Ce projet est introuvable.' using errcode = 'P0002';
  end if;

  if not (caller_role = 'admin' and caller_name = 'xing zhao') and caller_name is distinct from pilot_name then
    raise exception 'Seuls XING ZHAO et le pilote production de ce projet peuvent saisir la production actuelle.'
      using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_project_id, 0));
end;
$$;

revoke all on function public.toolmanager_authorize_weekly_production(text) from public, anon, authenticated;

create or replace function public.toolmanager_add_weekly_production_reading(
  p_project_id text, p_quantity bigint, p_recorded_at timestamptz, p_reference text
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.toolmanager_authorize_weekly_production(p_project_id);

  insert into public.toolmanager_weekly_production_readings (project_id, quantity, recorded_at, reference)
  values (p_project_id, p_quantity, p_recorded_at, coalesce(btrim(p_reference), ''))
  on conflict (project_id, recorded_at, quantity, reference) do nothing;
  if not found then return; end if;

  insert into public.toolmanager_weekly_production_actual as actual (project_id, quantity, recorded_at)
  values (p_project_id, p_quantity, p_recorded_at)
  on conflict (project_id) do update set
    quantity = excluded.quantity,
    recorded_at = excluded.recorded_at
  where actual.recorded_at <= excluded.recorded_at;
end;
$$;

revoke all on function public.toolmanager_add_weekly_production_reading(text, bigint, timestamptz, text) from public, anon, authenticated;
grant execute on function public.toolmanager_add_weekly_production_reading(text, bigint, timestamptz, text) to authenticated;

create or replace function public.toolmanager_add_weekly_production_reading(
  p_project_id text, p_quantity bigint, p_recorded_at timestamptz
) returns void
language sql
set search_path = ''
as $$
  select public.toolmanager_add_weekly_production_reading(p_project_id, p_quantity, p_recorded_at, '');
$$;

revoke all on function public.toolmanager_add_weekly_production_reading(text, bigint, timestamptz) from public, anon, authenticated;
grant execute on function public.toolmanager_add_weekly_production_reading(text, bigint, timestamptz) to authenticated;

-- Compatibilité avec les clients antérieurs à l’historique.
create or replace function public.toolmanager_save_weekly_production_actual(
  p_project_id text, p_quantity bigint, p_recorded_at timestamptz
) returns void
language sql
set search_path = ''
as $$
  select public.toolmanager_add_weekly_production_reading(p_project_id, p_quantity, p_recorded_at);
$$;

revoke all on function public.toolmanager_save_weekly_production_actual(text, bigint, timestamptz) from public, anon, authenticated;
grant execute on function public.toolmanager_save_weekly_production_actual(text, bigint, timestamptz) to authenticated;

create or replace function public.toolmanager_update_weekly_production_reading(
  p_project_id text, p_reading_id bigint, p_field text, p_value text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  updated public.toolmanager_weekly_production_readings%rowtype;
begin
  perform public.toolmanager_authorize_weekly_production(p_project_id);
  if p_field is null or p_field not in ('reference', 'quantity', 'recordedAt') then
    raise exception 'Champ de production inconnu.' using errcode = '22023';
  end if;

  update public.toolmanager_weekly_production_readings as reading
  set reference = case when p_field = 'reference' then coalesce(btrim(p_value), '') else reading.reference end,
      quantity = case when p_field = 'quantity' then p_value::bigint else reading.quantity end,
      recorded_at = case when p_field = 'recordedAt' then p_value::timestamptz else reading.recorded_at end
  where reading.project_id = p_project_id and reading.id = p_reading_id
  returning reading.* into updated;
  if not found then
    raise exception 'Ce relevé est introuvable.' using errcode = 'P0002';
  end if;

  insert into public.toolmanager_weekly_production_actual (project_id, quantity, recorded_at)
  select project_id, quantity, recorded_at from public.toolmanager_weekly_production_readings
  where project_id = p_project_id
  order by recorded_at desc, id desc
  limit 1
  on conflict (project_id) do update set
    quantity = excluded.quantity,
    recorded_at = excluded.recorded_at;

  return jsonb_build_object('id', updated.id, 'reference', updated.reference,
    'quantity', updated.quantity, 'recordedAt', updated.recorded_at);
end;
$$;

revoke all on function public.toolmanager_update_weekly_production_reading(text, bigint, text, text) from public, anon, authenticated;
grant execute on function public.toolmanager_update_weekly_production_reading(text, bigint, text, text) to authenticated;

notify pgrst, 'reload schema';
commit;
