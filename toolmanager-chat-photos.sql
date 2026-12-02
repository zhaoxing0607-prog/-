-- À exécuter après toolmanager-messages.sql.
begin;

alter table public.toolmanager_messages add column if not exists photo_path text;
alter table public.toolmanager_messages drop constraint if exists toolmanager_messages_body_check;
alter table public.toolmanager_messages drop constraint if exists toolmanager_chat_content_check;
alter table public.toolmanager_messages add constraint toolmanager_chat_content_check check (
  char_length(body) <= 2000 and (char_length(body) >= 1 or photo_path is not null)
  and (photo_path is null or photo_path ~
    ('^' || sender_id::text || '/' || recipient_id::text || '/[0-9a-f]{32}\.(jpg|png|webp)$'))
);
create unique index if not exists toolmanager_chat_photo_path_idx
  on public.toolmanager_messages (photo_path) where photo_path is not null;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('toolmanager-chat-photos', 'toolmanager-chat-photos', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "chat photo upload" on storage.objects;
create policy "chat photo upload" on storage.objects for insert to authenticated
with check (
  bucket_id = 'toolmanager-chat-photos'
  and split_part(name, '/', 1) = (select auth.uid())::text
  and split_part(name, '/', 2) <> (select auth.uid())::text
  and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f]{32}\.(jpg|png|webp)$'
  and exists (select 1 from public.toolmanager_members m where m.user_id = (select auth.uid()) and m.active)
  and exists (select 1 from public.toolmanager_members m where m.user_id::text = split_part(name, '/', 2) and m.active)
);

drop policy if exists "chat photo read" on storage.objects;
create policy "chat photo read" on storage.objects for select to authenticated
using (bucket_id = 'toolmanager-chat-photos');

-- Une éventuelle autre règle permissive de Storage ne rend pas les photos publiques.
drop policy if exists "chat photo participant restriction" on storage.objects;
create policy "chat photo participant restriction" on storage.objects as restrictive for select to authenticated
using (
  bucket_id <> 'toolmanager-chat-photos'
  or (
    exists (select 1 from public.toolmanager_members m where m.user_id = (select auth.uid()) and m.active)
    and (
      split_part(name, '/', 1) = (select auth.uid())::text
      or (split_part(name, '/', 2) = (select auth.uid())::text and exists (
        select 1 from public.toolmanager_messages msg
        where msg.photo_path = storage.objects.name and msg.recipient_id = (select auth.uid())
      ))
    )
  )
);

drop policy if exists "chat photo no anonymous read" on storage.objects;
create policy "chat photo no anonymous read" on storage.objects as restrictive for select to anon
using (bucket_id <> 'toolmanager-chat-photos');

drop policy if exists "chat photo no overwrite" on storage.objects;
create policy "chat photo no overwrite" on storage.objects as restrictive for update to public
using (bucket_id <> 'toolmanager-chat-photos') with check (bucket_id <> 'toolmanager-chat-photos');

-- Seul l’expéditeur peut nettoyer un envoi qui n’a pas créé de message.
drop policy if exists "chat photo discard pending upload" on storage.objects;
create policy "chat photo discard pending upload" on storage.objects for delete to authenticated
using (
  bucket_id = 'toolmanager-chat-photos'
  and split_part(name, '/', 1) = (select auth.uid())::text
  and exists (select 1 from public.toolmanager_members m where m.user_id = (select auth.uid()) and m.active)
  and not exists (select 1 from public.toolmanager_messages msg where msg.photo_path = storage.objects.name)
);

commit;
