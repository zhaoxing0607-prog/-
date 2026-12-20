-- Exécuter dans le SQL Editor Supabase après supabase-schema.sql.
begin;

create table if not exists public.toolmanager_weekly_reference_orders (
  id uuid primary key default gen_random_uuid(),
  project_id text not null,
  reference text not null check (char_length(btrim(reference)) between 1 and 120),
  quantity bigint not null check (quantity between 1 and 9007199254740991),
  delivery_date date,
  requirements text not null default '' check (char_length(requirements) <= 2000),
  updated_at timestamptz not null default clock_timestamp()
);

create unique index if not exists weekly_reference_orders_project_ref_key
on public.toolmanager_weekly_reference_orders (project_id, lower(btrim(reference)));

alter table public.toolmanager_weekly_reference_orders enable row level security;
revoke all on public.toolmanager_weekly_reference_orders from public, anon, authenticated;
grant select on public.toolmanager_weekly_reference_orders to authenticated;

drop policy if exists "active members read weekly reference orders" on public.toolmanager_weekly_reference_orders;
create policy "active members read weekly reference orders"
on public.toolmanager_weekly_reference_orders for select to authenticated
using (exists (
  select 1 from public.toolmanager_members
  where user_id = (select auth.uid()) and active
));

create or replace function public.toolmanager_write_weekly_reference_order(
  p_project_id text, p_id uuid, p_expected_updated_at timestamptz,
  p_reference text, p_quantity bigint, p_delivery_date date, p_requirements text, p_remove boolean
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_role text;
  caller_name text;
  lead_name text;
  pilot_name text;
  saved public.toolmanager_weekly_reference_orders;
begin
  select role, lower(btrim(display_name)) into caller_role, caller_name
  from public.toolmanager_members
  where user_id = auth.uid() and active;
  if not found then
    raise exception 'Compte non autorisé.' using errcode = '42501';
  end if;

  select lower(btrim(project.value->>'projectLead')),
    case when coalesce(nullif(project.value->>'projectType',''),'production')='production'
      then lower(btrim(project.value->>'pilot')) end
    into lead_name, pilot_name
  from public.toolmanager_state as workspace
  cross join lateral jsonb_array_elements(workspace.data->'weeklyTrackingProjects') as project(value)
  where workspace.workspace_key = 'expedit' and project.value->>'id' = p_project_id
  for share of workspace;
  if not found then
    raise exception 'Ce projet est introuvable.' using errcode = 'P0002';
  end if;

  if caller_role <> 'admin' and (
    coalesce(caller_name, '') = ''
    or (caller_name is distinct from lead_name and
        (p_remove is not false or caller_name is distinct from pilot_name))
    or (select count(*) from public.toolmanager_members where active and lower(btrim(display_name)) = caller_name) <> 1
  ) then
    raise exception 'Vous ne pouvez pas effectuer cette opération sur les objectifs de ce projet.' using errcode = '42501';
  end if;

  if p_remove then
    delete from public.toolmanager_weekly_reference_orders
    where project_id = p_project_id and id = p_id and updated_at = p_expected_updated_at
    returning * into saved;
  elsif p_id is null then
    insert into public.toolmanager_weekly_reference_orders (project_id, reference, quantity, delivery_date, requirements)
    values (p_project_id, btrim(p_reference), p_quantity, p_delivery_date, coalesce(btrim(p_requirements), ''))
    returning * into saved;
  else
    update public.toolmanager_weekly_reference_orders
    set reference = btrim(p_reference), quantity = p_quantity, delivery_date = p_delivery_date,
      requirements = coalesce(btrim(p_requirements), ''), updated_at = clock_timestamp()
    where project_id = p_project_id and id = p_id and updated_at = p_expected_updated_at
    returning * into saved;
  end if;

  if not found then
    raise exception 'Cette commande a changé ou n’existe plus. Rouvrez l’éditeur pour réessayer.' using errcode = 'P0002';
  end if;
  return to_jsonb(saved);
end;
$$;

revoke all on function public.toolmanager_write_weekly_reference_order(text, uuid, timestamptz, text, bigint, date, text, boolean) from public, anon, authenticated;
grant execute on function public.toolmanager_write_weekly_reference_order(text, uuid, timestamptz, text, bigint, date, text, boolean) to authenticated;

-- One transaction for the requirements dialog. Reuse the existing role and revision checks.
create or replace function public.toolmanager_save_production_plan(
  p_project_id text, p_targets jsonb, p_orders jsonb
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  item jsonb;
  saved jsonb := '[]';
begin
  if jsonb_typeof(p_orders) is distinct from 'array' or jsonb_array_length(p_orders)=0 then
    raise exception 'Aucune référence à enregistrer.';
  end if;
  if p_targets is not null then
    perform public.toolmanager_save_weekly_requirements(p_project_id, (p_targets->>'deadline')::date,
      (p_targets->>'quantity')::bigint, (p_targets->>'projectAmountCents')::bigint);
  end if;
  for item in select value from jsonb_array_elements(p_orders) loop
    if item->>'delivery_date' is null then raise exception 'Délai obligatoire.'; end if;
    saved := saved || jsonb_build_array(public.toolmanager_write_weekly_reference_order(
      p_project_id, (item->>'id')::uuid, (item->>'updated_at')::timestamptz, item->>'reference',
      (item->>'quantity')::bigint, (item->>'delivery_date')::date, item->>'requirements', false));
  end loop;
  return saved;
end $$;
revoke all on function public.toolmanager_save_production_plan(text,jsonb,jsonb) from public, anon;
grant execute on function public.toolmanager_save_production_plan(text,jsonb,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
