-- ============================================================
-- LingoChat PWA — Supabase Database Schema (Giai đoạn 1)
-- Bảng: profiles, messages + RLS + Supabase Realtime
-- ============================================================

-- 1. Bảng profiles: lưu thông tin người dùng và ngôn ngữ mặc định
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text not null default '',
  language text check (language in ('vi', 'en')),
  avatar_color text not null default '#2563eb',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Tự động cập nhật updated_at khi sửa profile
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row
  execute function public.set_updated_at();

-- Tự động tạo dòng profile khi user mới đăng ký qua Supabase Auth
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  default_name text;
begin
  default_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    split_part(coalesce(new.email, 'user'), '@', 1)
  );

  insert into public.profiles (id, email, display_name, language)
  values (new.id, coalesce(new.email, ''), default_name, null)
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

-- 2. Bảng messages: lưu tin nhắn 1-1 gồm cả bản gốc và bản dịch
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  receiver_id uuid not null references public.profiles(id) on delete cascade,
  original_text text not null,
  translated_text text not null,
  source_language text not null check (source_language in ('vi', 'en')),
  target_language text not null check (target_language in ('vi', 'en')),
  created_at timestamptz not null default now()
);

-- Index tối ưu truy vấn hội thoại 1-1 theo thời gian
create index if not exists idx_messages_pair_created
  on public.messages (sender_id, receiver_id, created_at desc);

create index if not exists idx_messages_receiver_sender_created
  on public.messages (receiver_id, sender_id, created_at desc);

-- ============================================================
-- 3. Row Level Security (RLS)
-- ============================================================

alter table public.profiles enable row level security;
alter table public.messages enable row level security;

-- Policies cho bảng profiles
drop policy if exists "Authenticated users can view all profiles" on public.profiles;
create policy "Authenticated users can view all profiles"
  on public.profiles
  for select
  to authenticated
  using (true);

drop policy if exists "Users can insert their own profile" on public.profiles;
create policy "Users can insert their own profile"
  on public.profiles
  for insert
  to authenticated
  with check (auth.uid() = id);

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles
  for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Policies cho bảng messages
drop policy if exists "Users can read their own conversations" on public.messages;
create policy "Users can read their own conversations"
  on public.messages
  for select
  to authenticated
  using (auth.uid() = sender_id or auth.uid() = receiver_id);

drop policy if exists "Users can send messages as themselves" on public.messages;
create policy "Users can send messages as themselves"
  on public.messages
  for insert
  to authenticated
  with check (auth.uid() = sender_id);

-- ============================================================
-- 4. Bật Supabase Realtime cho bảng messages (và profiles)
-- ============================================================

alter table public.messages replica identity full;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'profiles'
  ) then
    alter publication supabase_realtime add table public.profiles;
  end if;
end $$;
