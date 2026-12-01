-- MME shared cloud database setup for Supabase
-- Run once in Supabase Dashboard > SQL Editor > New query.
create extension if not exists pgcrypto;

create table if not exists public.mme_companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.mme_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  company_id uuid references public.mme_companies(id) on delete set null,
  full_name text not null default '',
  role text not null default 'employee' check (role in ('owner','employee')),
  created_at timestamptz not null default now()
);

create table if not exists public.mme_app_state (
  company_id uuid primary key references public.mme_companies(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);

create table if not exists public.mme_company_invites (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.mme_companies(id) on delete cascade,
  token_hash text not null unique,
  role text not null default 'employee' check (role = 'employee'),
  expires_at timestamptz not null default (now() + interval '7 days'),
  used_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create or replace function public.mme_current_company_id()
returns uuid language sql stable security definer
set search_path = public
as $$
  select company_id from public.mme_profiles where user_id = auth.uid()
$$;

create or replace function public.mme_is_owner()
returns boolean language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.mme_profiles
    where user_id = auth.uid() and role = 'owner' and company_id is not null
  )
$$;

create or replace function public.mme_handle_new_user()
returns trigger language plpgsql security definer
set search_path = public
as $$
begin
  insert into public.mme_profiles(user_id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name',''))
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists mme_on_auth_user_created on auth.users;
create trigger mme_on_auth_user_created
after insert on auth.users
for each row execute procedure public.mme_handle_new_user();

create or replace function public.mme_bootstrap_company(p_name text)
returns uuid language plpgsql security definer
set search_path = public
as $$
declare v_company uuid;
begin
  if auth.uid() is null then raise exception 'يجب تسجيل الدخول أولاً'; end if;
  if exists (select 1 from public.mme_profiles where user_id=auth.uid() and company_id is not null) then
    raise exception 'هذا الحساب مرتبط بمنشأة بالفعل';
  end if;
  if exists (select 1 from public.mme_profiles where role='owner' and company_id is not null) then
    raise exception 'تم إعداد حساب المدير الأول مسبقاً؛ استخدم رمز دعوة الموظف';
  end if;
  insert into public.mme_companies(name) values (coalesce(nullif(trim(p_name),''),'MME Medical Engineering'))
  returning id into v_company;
  update public.mme_profiles set company_id=v_company, role='owner' where user_id=auth.uid();
  insert into public.mme_app_state(company_id,data,updated_by)
  values(v_company,'{}'::jsonb,auth.uid());
  return v_company;
end;
$$;

create or replace function public.mme_create_employee_invite()
returns text language plpgsql security definer
set search_path = public, extensions
as $$
declare v_code text; v_company uuid;
begin
  if not public.mme_is_owner() then raise exception 'هذه العملية متاحة للمدير فقط'; end if;
  v_company := public.mme_current_company_id();
  v_code := encode(gen_random_bytes(18),'hex');
  insert into public.mme_company_invites(company_id,token_hash)
  values(v_company,encode(digest(v_code,'sha256'),'hex'));
  return v_code;
end;
$$;

create or replace function public.mme_accept_employee_invite(p_code text)
returns uuid language plpgsql security definer
set search_path = public, extensions
as $$
declare v_company uuid; v_invite uuid;
begin
  if auth.uid() is null then raise exception 'يجب تسجيل الدخول أولاً'; end if;
  if exists (select 1 from public.mme_profiles where user_id=auth.uid() and company_id is not null) then
    raise exception 'هذا الحساب مرتبط بمنشأة بالفعل';
  end if;
  select id,company_id into v_invite,v_company
  from public.mme_company_invites
  where token_hash=encode(digest(trim(p_code),'sha256'),'hex')
    and used_by is null and expires_at > now()
  limit 1 for update;
  if v_invite is null then raise exception 'رمز الدعوة غير صحيح أو منتهي'; end if;
  update public.mme_company_invites set used_by=auth.uid() where id=v_invite;
  update public.mme_profiles set company_id=v_company,role='employee' where user_id=auth.uid();
  return v_company;
end;
$$;

alter table public.mme_companies enable row level security;
alter table public.mme_profiles enable row level security;
alter table public.mme_app_state enable row level security;
alter table public.mme_company_invites enable row level security;

drop policy if exists "mme company members can read company" on public.mme_companies;
create policy "mme company members can read company" on public.mme_companies
for select to authenticated using (id=public.mme_current_company_id());

drop policy if exists "mme members can read profiles" on public.mme_profiles;
create policy "mme members can read profiles" on public.mme_profiles
for select to authenticated using (company_id=public.mme_current_company_id() or user_id=auth.uid());

drop policy if exists "mme users update own name" on public.mme_profiles;
create policy "mme users update own name" on public.mme_profiles
for update to authenticated using (user_id=auth.uid())
with check (user_id=auth.uid() and company_id=public.mme_current_company_id());

drop policy if exists "mme members read shared data" on public.mme_app_state;
create policy "mme members read shared data" on public.mme_app_state
for select to authenticated using (company_id=public.mme_current_company_id());

drop policy if exists "mme members create shared data" on public.mme_app_state;
create policy "mme members create shared data" on public.mme_app_state
for insert to authenticated with check (company_id=public.mme_current_company_id());

drop policy if exists "mme members update shared data" on public.mme_app_state;
create policy "mme members update shared data" on public.mme_app_state
for update to authenticated using (company_id=public.mme_current_company_id())
with check (company_id=public.mme_current_company_id());

grant usage on schema public to authenticated;
grant select on public.mme_companies, public.mme_profiles, public.mme_app_state to authenticated;
grant update (full_name) on public.mme_profiles to authenticated;
grant insert, update on public.mme_app_state to authenticated;
grant execute on function public.mme_bootstrap_company(text) to authenticated;
grant execute on function public.mme_create_employee_invite() to authenticated;
grant execute on function public.mme_accept_employee_invite(text) to authenticated;
grant execute on function public.mme_current_company_id() to authenticated;
grant execute on function public.mme_is_owner() to authenticated;

-- Product images are public to display in the catalog; uploads are restricted
-- to a folder named with the authenticated user's company UUID.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('mme-product-images','mme-product-images',true,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=true, file_size_limit=5242880,
  allowed_mime_types=array['image/jpeg','image/png','image/webp'];

drop policy if exists "mme company members upload product images" on storage.objects;
create policy "mme company members upload product images" on storage.objects
for insert to authenticated
with check (
  bucket_id='mme-product-images'
  and (storage.foldername(name))[1]=public.mme_current_company_id()::text
);

drop policy if exists "mme company members update product images" on storage.objects;
create policy "mme company members update product images" on storage.objects
for update to authenticated
using (
  bucket_id='mme-product-images'
  and (storage.foldername(name))[1]=public.mme_current_company_id()::text
)
with check (
  bucket_id='mme-product-images'
  and (storage.foldername(name))[1]=public.mme_current_company_id()::text
);

drop policy if exists "mme company members delete product images" on storage.objects;
create policy "mme company members delete product images" on storage.objects
for delete to authenticated
using (
  bucket_id='mme-product-images'
  and (storage.foldername(name))[1]=public.mme_current_company_id()::text
);


-- Enable real-time updates for the shared company snapshot.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname='supabase_realtime'
      and schemaname='public'
      and tablename='mme_app_state'
  ) then
    alter publication supabase_realtime add table public.mme_app_state;
  end if;
end $$;
