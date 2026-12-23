-- MME internal messaging: private chats, managed groups, attachments and realtime.
create table if not exists public.mme_conversations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.mme_companies(id) on delete cascade,
  kind text not null check (kind in ('direct','group','general')),
  title text not null default '',
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.mme_conversation_members (
  conversation_id uuid not null references public.mme_conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  added_by uuid not null references auth.users(id),
  joined_at timestamptz not null default now(),
  primary key (conversation_id,user_id)
);

create table if not exists public.mme_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.mme_conversations(id) on delete cascade,
  company_id uuid not null references public.mme_companies(id) on delete cascade,
  sender_id uuid not null references auth.users(id),
  body text not null default '',
  attachment_path text,
  attachment_type text,
  created_at timestamptz not null default now(),
  constraint mme_message_has_content check (length(trim(body)) > 0 or attachment_path is not null)
);

create index if not exists mme_conversations_company_created_idx on public.mme_conversations(company_id,created_at desc);
create index if not exists mme_members_user_idx on public.mme_conversation_members(user_id,conversation_id);
create index if not exists mme_messages_conversation_created_idx on public.mme_messages(conversation_id,created_at);

create or replace function public.mme_is_conversation_member(p_conversation_id uuid)
returns boolean language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.mme_conversation_members m
    join public.mme_conversations c on c.id=m.conversation_id
    where m.conversation_id=p_conversation_id
      and m.user_id=auth.uid()
      and c.company_id=public.mme_current_company_id()
  )
$$;

create or replace function public.mme_can_access_chat_file(p_name text)
returns boolean language sql stable security definer
set search_path = public
as $$
  select
    split_part(p_name,'/',1)=public.mme_current_company_id()::text
    and public.mme_is_conversation_member(nullif(split_part(p_name,'/',2),'')::uuid)
$$;

create or replace function public.mme_can_add_conversation_member(p_conversation_id uuid, p_user_id uuid)
returns boolean language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.mme_conversations c
    join public.mme_profiles p on p.user_id=p_user_id
    where c.id=p_conversation_id
      and c.company_id=public.mme_current_company_id()
      and p.company_id=c.company_id
      and (
        public.mme_is_owner()
        or (c.created_by=auth.uid() and c.kind='direct')
      )
  )
$$;

alter table public.mme_conversations enable row level security;
alter table public.mme_conversation_members enable row level security;
alter table public.mme_messages enable row level security;

drop policy if exists "mme members read their conversations" on public.mme_conversations;
create policy "mme members read their conversations" on public.mme_conversations
for select to authenticated
using (company_id=public.mme_current_company_id() and public.mme_is_conversation_member(id));

drop policy if exists "mme company members create conversations" on public.mme_conversations;
create policy "mme company members create conversations" on public.mme_conversations
for insert to authenticated
with check (
  company_id=public.mme_current_company_id()
  and created_by=auth.uid()
  and (kind='direct' or public.mme_is_owner())
);

drop policy if exists "mme members read conversation members" on public.mme_conversation_members;
create policy "mme members read conversation members" on public.mme_conversation_members
for select to authenticated
using (public.mme_is_conversation_member(conversation_id));

drop policy if exists "mme creator or owner adds company members" on public.mme_conversation_members;
create policy "mme creator or owner adds company members" on public.mme_conversation_members
for insert to authenticated
with check (
  user_id in (select p.user_id from public.mme_profiles p where p.company_id=public.mme_current_company_id())
  and added_by=auth.uid()
  and public.mme_can_add_conversation_member(conversation_id,user_id)
);

drop policy if exists "mme owner or member leaves conversation" on public.mme_conversation_members;
create policy "mme owner or member leaves conversation" on public.mme_conversation_members
for delete to authenticated
using (
  user_id=auth.uid()
  or (public.mme_is_owner() and exists (
    select 1 from public.mme_conversations c
    where c.id=conversation_id and c.company_id=public.mme_current_company_id()
  ))
);

drop policy if exists "mme members read messages" on public.mme_messages;
create policy "mme members read messages" on public.mme_messages
for select to authenticated
using (company_id=public.mme_current_company_id() and public.mme_is_conversation_member(conversation_id));

drop policy if exists "mme members send messages" on public.mme_messages;
create policy "mme members send messages" on public.mme_messages
for insert to authenticated
with check (
  sender_id=auth.uid()
  and company_id=public.mme_current_company_id()
  and public.mme_is_conversation_member(conversation_id)
);

drop policy if exists "mme sender or owner deletes messages" on public.mme_messages;
create policy "mme sender or owner deletes messages" on public.mme_messages
for delete to authenticated
using (
  sender_id=auth.uid()
  or (public.mme_is_owner() and company_id=public.mme_current_company_id())
);

grant usage on schema public to authenticated;
grant select, insert on public.mme_conversations to authenticated;
grant select, insert, delete on public.mme_conversation_members to authenticated;
grant select, insert, delete on public.mme_messages to authenticated;
grant execute on function public.mme_is_conversation_member(uuid) to authenticated;
grant execute on function public.mme_can_access_chat_file(text) to authenticated;
grant execute on function public.mme_can_add_conversation_member(uuid,uuid) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('mme-chat-files','mme-chat-files',false,15728640,array[
  'image/jpeg','image/png','image/webp','image/gif',
  'audio/webm','audio/ogg','audio/mp4','audio/mpeg','audio/wav','audio/aac'
])
on conflict (id) do update set
  public=false,
  file_size_limit=15728640,
  allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists "mme chat members upload their attachments" on storage.objects;
create policy "mme chat members upload their attachments" on storage.objects
for insert to authenticated
with check (
  bucket_id='mme-chat-files'
  and split_part(name,'/',3)=auth.uid()::text
  and public.mme_can_access_chat_file(name)
);

drop policy if exists "mme chat members read attachments" on storage.objects;
create policy "mme chat members read attachments" on storage.objects
for select to authenticated
using (bucket_id='mme-chat-files' and public.mme_can_access_chat_file(name));

drop policy if exists "mme chat owners or uploaders delete attachments" on storage.objects;
create policy "mme chat owners or uploaders delete attachments" on storage.objects
for delete to authenticated
using (
  bucket_id='mme-chat-files'
  and public.mme_can_access_chat_file(name)
  and (split_part(name,'/',3)=auth.uid()::text or public.mme_is_owner())
);

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname='supabase_realtime' and schemaname='public' and tablename='mme_messages'
  ) then
    alter publication supabase_realtime add table public.mme_messages;
  end if;
end $$;

-- Do not expose SECURITY DEFINER helper RPCs to anonymous clients.
revoke execute on function public.mme_is_conversation_member(uuid) from public, anon;
revoke execute on function public.mme_can_access_chat_file(text) from public, anon;
revoke execute on function public.mme_can_add_conversation_member(uuid,uuid) from public, anon;
grant execute on function public.mme_is_conversation_member(uuid) to authenticated;
grant execute on function public.mme_can_access_chat_file(text) to authenticated;
grant execute on function public.mme_can_add_conversation_member(uuid,uuid) to authenticated;
