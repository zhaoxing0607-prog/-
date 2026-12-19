-- À exécuter après toolmanager-chat-photos.sql.
begin;

alter table public.toolmanager_messages add column if not exists attachment_path text;
alter table public.toolmanager_messages add column if not exists attachment_name text;
alter table public.toolmanager_messages drop constraint if exists toolmanager_chat_content_check;
alter table public.toolmanager_messages add constraint toolmanager_chat_content_check check (
  char_length(body) <= 2000
  and (char_length(body) >= 1 or photo_path is not null or attachment_path is not null)
  and (photo_path is null or photo_path ~
    ('^' || sender_id::text || '/' || recipient_id::text || '/[0-9a-f]{32}\.(jpg|png|webp)$'))
  and (
    (attachment_path is null and attachment_name is null)
    or (photo_path is null and attachment_path is not null and attachment_name is not null
      and char_length(attachment_name) between 1 and 240
      and attachment_name !~ '[[:cntrl:]]' and strpos(attachment_name, '/') = 0
      and strpos(attachment_name, chr(92)) = 0
      and attachment_path ~ ('^' || sender_id::text || '/' || recipient_id::text || '/[0-9a-f]{32}\.(pdf|docx|xlsx|pptx|txt|csv|tiff?|bin)$'))
  )
);
create unique index if not exists toolmanager_chat_attachment_path_idx
  on public.toolmanager_messages (attachment_path) where attachment_path is not null;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('toolmanager-chat-files', 'toolmanager-chat-files', false, 10485760, array[
  'application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'text/plain', 'text/csv', 'image/tiff', 'application/octet-stream'
]) on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "chat file upload" on storage.objects;
create policy "chat file upload" on storage.objects for insert to authenticated
with check (bucket_id = 'toolmanager-chat-files');

drop policy if exists "chat file sender restriction" on storage.objects;
create policy "chat file sender restriction" on storage.objects as restrictive for insert to public
with check (bucket_id <> 'toolmanager-chat-files' or (
  split_part(name, '/', 1) = (select auth.uid())::text
  and split_part(name, '/', 2) <> (select auth.uid())::text
  and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f]{32}\.(pdf|docx|xlsx|pptx|txt|csv|tiff?|bin)$'
  and exists (select 1 from public.toolmanager_members m where m.user_id = (select auth.uid()) and m.active)
  and exists (select 1 from public.toolmanager_members m where m.user_id::text = split_part(name, '/', 2) and m.active)
));

drop policy if exists "chat file read" on storage.objects;
create policy "chat file read" on storage.objects for select to authenticated
using (bucket_id = 'toolmanager-chat-files');

drop policy if exists "chat file participant restriction" on storage.objects;
create policy "chat file participant restriction" on storage.objects as restrictive for select to public
using (bucket_id <> 'toolmanager-chat-files' or (
  exists (select 1 from public.toolmanager_members m where m.user_id = (select auth.uid()) and m.active)
  and (split_part(name, '/', 1) = (select auth.uid())::text
    or (split_part(name, '/', 2) = (select auth.uid())::text and exists (
      select 1 from public.toolmanager_messages msg
      where msg.attachment_path = storage.objects.name and msg.recipient_id = (select auth.uid())
    )))
));

drop policy if exists "chat file no overwrite" on storage.objects;
create policy "chat file no overwrite" on storage.objects as restrictive for update to public
using (bucket_id <> 'toolmanager-chat-files') with check (bucket_id <> 'toolmanager-chat-files');

drop policy if exists "chat file discard upload" on storage.objects;
create policy "chat file discard upload" on storage.objects for delete to authenticated
using (bucket_id = 'toolmanager-chat-files');

drop policy if exists "chat file deletion restriction" on storage.objects;
create policy "chat file deletion restriction" on storage.objects as restrictive for delete to public
using (bucket_id <> 'toolmanager-chat-files' or (
  split_part(name, '/', 1) = (select auth.uid())::text
  and exists (select 1 from public.toolmanager_members m where m.user_id = (select auth.uid()) and m.active)
  and not exists (select 1 from public.toolmanager_messages msg where msg.attachment_path = storage.objects.name)
));

commit;
