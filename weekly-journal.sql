-- Install after supabase-schema.sql, before switching clients to the shared journal.
begin;
create table if not exists public.toolmanager_weekly_journal (
  project_id text not null,
  id text not null,
  date date not null,
  text text not null default '' check (char_length(text) <= 8000),
  author text not null default '',
  photos jsonb not null default '[]' check (jsonb_array_length(photos) <= 8),
  "createdAt" timestamptz not null default clock_timestamp(),
  "updatedAt" timestamptz not null default clock_timestamp(),
  primary key (project_id,id),
  check (btrim(text) <> '' or jsonb_array_length(photos) > 0)
);
alter table public.toolmanager_weekly_journal enable row level security;
revoke all on public.toolmanager_weekly_journal from public, anon, authenticated;
grant select, insert(project_id,id,date,text,photos), update(date,text,photos)
  on public.toolmanager_weekly_journal to authenticated;

drop trigger if exists stamp_journal on public.toolmanager_weekly_journal;
insert into public.toolmanager_weekly_journal(project_id,id,date,text,author,photos,"createdAt","updatedAt")
select p->>'id', e->>'id', (e->>'date')::date, coalesce(e->>'text',''), coalesce(e->>'author',''),
  coalesce(e->'photos','[]'), coalesce((e->>'createdAt')::timestamptz,now()), coalesce((e->>'updatedAt')::timestamptz,now())
from public.toolmanager_state s
cross join lateral jsonb_array_elements(s.data->'weeklyTrackingProjects') p
cross join lateral jsonb_array_elements(p->'journalEntries') e
where s.workspace_key='expedit'
on conflict do nothing;

-- Resolve legacy names once only. Never transfer an unclaimed note on a later rename.
do $$
begin
  if not exists (select from information_schema.columns where table_schema='public'
      and table_name='toolmanager_weekly_journal' and column_name='author_id') then
    alter table public.toolmanager_weekly_journal add column author_id uuid;
    update public.toolmanager_weekly_journal j set author_id=m.user_id
    from public.toolmanager_members m
    where btrim(j.author) <> '' and lower(btrim(j.author))=lower(btrim(m.display_name))
      and not exists (select from public.toolmanager_members other where other.user_id<>m.user_id
        and lower(btrim(other.display_name))=lower(btrim(m.display_name)));
  end if;
end $$;

-- Members can only read their own account. Expose only the caller's eligibility,
-- never other accounts. Duplicate active names cannot identify a project member.
create schema if not exists journal_private;
grant usage on schema journal_private to authenticated;
create or replace view journal_private.my_projects with (security_barrier=true) as
select p->>'id' as project_id
from public.toolmanager_state s
cross join lateral jsonb_array_elements(s.data->'weeklyTrackingProjects') p
join public.toolmanager_members m on m.user_id=(select auth.uid()) and m.active
where s.workspace_key='expedit' and (m.role='admin' or (
  btrim(m.display_name) <> '' and lower(btrim(m.display_name)) in
    (lower(btrim(p->>'projectLead')),lower(btrim(p->>'pilot')),lower(btrim(p->>'support')),lower(btrim(p->>'operator')))
  and not exists (select 1 from public.toolmanager_members other where other.active
    and other.user_id <> m.user_id and lower(btrim(other.display_name))=lower(btrim(m.display_name)))
));
revoke all on journal_private.my_projects from public, anon, authenticated;
grant select on journal_private.my_projects to authenticated;

drop policy if exists journal_read on public.toolmanager_weekly_journal;
create policy journal_read on public.toolmanager_weekly_journal for select to authenticated
using (exists(select from public.toolmanager_members where user_id=(select auth.uid()) and active));
drop policy if exists journal_add on public.toolmanager_weekly_journal;
create policy journal_add on public.toolmanager_weekly_journal for insert to authenticated
with check (author_id=(select auth.uid()) and project_id in (select project_id from journal_private.my_projects));
drop policy if exists journal_edit on public.toolmanager_weekly_journal;
create policy journal_edit on public.toolmanager_weekly_journal for update to authenticated
using (author_id=(select auth.uid()) and project_id in (select project_id from journal_private.my_projects))
with check (author_id=(select auth.uid()) and project_id in (select project_id from journal_private.my_projects));

create or replace function journal_private.stamp_entry() returns trigger
language plpgsql security invoker set search_path='' as $$
declare caller public.toolmanager_members;
begin
  select * into strict caller from public.toolmanager_members where user_id=auth.uid() and active;
  if caller.role is distinct from 'admin' and new.photos is distinct from
      (case when tg_op='INSERT' then '[]'::jsonb else old.photos end) then
    raise exception 'Photos non autorisées.' using errcode='42501';
  end if;
  if tg_op='INSERT' then
    new.author_id := caller.user_id;
    new.author := coalesce(caller.display_name,'');
  end if;
  new."updatedAt" := clock_timestamp();
  return new;
end $$;
create trigger stamp_journal before insert or update on public.toolmanager_weekly_journal
for each row execute function journal_private.stamp_entry();
notify pgrst, 'reload schema';
commit;
