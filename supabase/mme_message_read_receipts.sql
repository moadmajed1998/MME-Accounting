create table if not exists public.mme_message_reads (
  message_id uuid not null references public.mme_messages(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (message_id, user_id)
);
create index if not exists mme_message_reads_user_idx on public.mme_message_reads(user_id, message_id);
alter table public.mme_message_reads enable row level security;
drop policy if exists "mme conversation members read receipts" on public.mme_message_reads;
create policy "mme conversation members read receipts"
on public.mme_message_reads for select to authenticated
using (exists (select 1 from public.mme_messages m where m.id=message_id and public.mme_is_conversation_member(m.conversation_id)));
drop policy if exists "mme recipients mark messages read" on public.mme_message_reads;
create policy "mme recipients mark messages read"
on public.mme_message_reads for insert to authenticated
with check (user_id=auth.uid() and exists (select 1 from public.mme_messages m where m.id=message_id and m.sender_id<>auth.uid() and public.mme_is_conversation_member(m.conversation_id)));
grant select, insert on public.mme_message_reads to authenticated;
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='mme_message_reads') then
    alter publication supabase_realtime add table public.mme_message_reads;
  end if;
end $$;