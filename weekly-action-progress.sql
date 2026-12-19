-- Install after weekly-journal.sql. Members never receive UPDATE on the workspace.
begin;
-- Internal capability: lock the shared document and rebuild the path from stored
-- identities. No arbitrary JSON paths, owner names or patch objects from clients.
create or replace function journal_private.save_action_progress(
  pid text, mid text, grp text, idx integer, expected jsonb, done boolean, note text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uid uuid := auth.uid();
  who text;
  doc jsonb; project jsonb; meeting jsonb; owner_obj jsonb; task jsonb;
  loc text[]; pos integer; field text; legacy boolean; stamp timestamptz;
begin
  if uid is null or idx is null or idx < 0 or done is null or note is null
      or length(note)>8000 or grp is null then raise exception 'Requête invalide.'; end if;
  select lower(btrim(display_name)) into who from public.toolmanager_members
    where user_id=uid and active;
  if coalesce(who,'')='' or exists(select from public.toolmanager_members
    where active and user_id<>uid and lower(btrim(display_name))=who)
    then raise exception 'Compte non autorisé.' using errcode='42501'; end if;
  select data into strict doc from public.toolmanager_state where workspace_key='expedit' for update;
  select value, ordinality-1 into strict project,pos from jsonb_array_elements(doc->'weeklyTrackingProjects')
    with ordinality where value->>'id'=pid;
  if not exists(select from unnest(array['projectLead','pilot','support','operator']) k
      where lower(btrim(project->>k))=who) then
    raise exception 'Projet non autorisé.' using errcode='42501';
  end if;
  loc := array['weeklyTrackingProjects',pos::text,'meetings'];
  select value, ordinality-1 into strict meeting,pos from jsonb_array_elements(project->'meetings')
    with ordinality where value->>'id'=mid;
  loc := array_append(loc,pos::text);
  if left(grp,6)='point:' then
    select ordinality-1 into strict pos from jsonb_array_elements(meeting->'additionalProblems')
      with ordinality where value->>'id'=substr(grp,7);
    loc := loc || array['additionalProblems',pos::text];
  elsif grp not in ('primary','unlinked') then raise exception 'Groupe invalide.'; end if;
  owner_obj := doc #> loc;
  field := case when grp='unlinked' then 'unlinkedActions' else 'actions' end;
  legacy := field='actions' and idx=0 and coalesce(jsonb_typeof(owner_obj->field),'null')='null';
  if legacy then
    task := jsonb_build_object('text',coalesce(owner_obj->>'action',''),'actor',coalesce(owner_obj->>'actor',''));
  elsif jsonb_typeof(owner_obj->field)='array' then task := owner_obj->field->idx; end if;
  if task is null or task is distinct from expected then
    raise exception 'Action modifiée. Actualisez le projet avant de réessayer.';
  end if;
  if not exists(select from jsonb_array_elements_text(case when jsonb_typeof(task->'actors')='array'
    then task->'actors' else jsonb_build_array(task->>'actor') end) a where lower(btrim(a))=who)
    then raise exception 'Action non attribuée à votre compte.' using errcode='42501'; end if;
  stamp := clock_timestamp();
  if done is distinct from coalesce(task->'completed'='true'::jsonb,false) then
    task := (task - 'completedAt' - 'notCompleted' - 'delayed') || jsonb_build_object('completed',done);
    if done then task := task || jsonb_build_object('completedAt',stamp); end if;
  end if;
  if note <> coalesce(task->>'comment','') then
    task := (task - 'commentDate') || jsonb_build_object('comment',note);
    if note<>'' or jsonb_array_length(task->'commentPhotos')>0 then
      task := task || jsonb_build_object('commentDate',(stamp at time zone 'Europe/Paris')::date);
    end if;
  end if;
  if task=expected then return task; end if;
  update public.toolmanager_state set data=case when legacy then
    jsonb_set(doc,array_append(loc,field),jsonb_build_array(task))
    else jsonb_set(doc,loc || array[field,idx::text],task,false) end,
    updated_by=uid, updated_at=greatest(stamp,updated_at+interval '1 millisecond')
    where workspace_key='expedit';
  return task;
end $$;
create or replace function public.toolmanager_save_action_progress(
  pid text, mid text, grp text, idx integer, expected jsonb, done boolean, note text
) returns jsonb language sql security invoker set search_path='' as $$
  select journal_private.save_action_progress(pid,mid,grp,idx,expected,done,note)
$$;
revoke all on function journal_private.save_action_progress(text,text,text,integer,jsonb,boolean,text),
  public.toolmanager_save_action_progress(text,text,text,integer,jsonb,boolean,text) from public,anon;
grant execute on function journal_private.save_action_progress(text,text,text,integer,jsonb,boolean,text),
  public.toolmanager_save_action_progress(text,text,text,integer,jsonb,boolean,text) to authenticated;
notify pgrst,'reload schema';
commit;
