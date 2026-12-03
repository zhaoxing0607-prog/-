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

create or replace function public.toolmanager_save_weekly_production_actual(
  p_project_id text, p_quantity bigint, p_recorded_at timestamptz
) returns void
language plpgsql
security definer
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

  insert into public.toolmanager_weekly_production_actual (project_id, quantity, recorded_at)
  values (p_project_id, p_quantity, p_recorded_at)
  on conflict (project_id) do update set
    quantity = excluded.quantity,
    recorded_at = excluded.recorded_at;
end;
$$;

revoke all on function public.toolmanager_save_weekly_production_actual(text, bigint, timestamptz) from public, anon, authenticated;
grant execute on function public.toolmanager_save_weekly_production_actual(text, bigint, timestamptz) to authenticated;
commit;
