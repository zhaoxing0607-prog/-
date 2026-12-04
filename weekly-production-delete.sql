begin;

create or replace function public.toolmanager_delete_weekly_production_reading(
  p_project_id text, p_reading_id bigint
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.toolmanager_authorize_weekly_production(p_project_id);

  delete from public.toolmanager_weekly_production_readings
  where project_id = p_project_id and id = p_reading_id;
  if not found then
    raise exception 'Ce relevé est introuvable.' using errcode = 'P0002';
  end if;

  insert into public.toolmanager_weekly_production_actual (project_id, quantity, recorded_at)
  select project_id, quantity, recorded_at
  from public.toolmanager_weekly_production_readings
  where project_id = p_project_id
  order by recorded_at desc, id desc
  limit 1
  on conflict (project_id) do update set
    quantity = excluded.quantity, recorded_at = excluded.recorded_at;
  if not found then
    delete from public.toolmanager_weekly_production_actual where project_id = p_project_id;
  end if;
end;
$$;

revoke all on function public.toolmanager_delete_weekly_production_reading(text, bigint) from public, anon, authenticated;
grant execute on function public.toolmanager_delete_weekly_production_reading(text, bigint) to authenticated;
notify pgrst, 'reload schema';
commit;
