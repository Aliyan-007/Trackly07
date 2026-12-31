-- Trackly: study-materials bucket security, fixed server-side daily upload quota,
-- distributed AI rate limiting, and persistent welcome-email idempotency.
-- Run in Supabase Dashboard -> SQL Editor AFTER running the pre-migration inspection queries.

-- 1. Ensure private bucket with server-enforced 10 MB limit and PDF/PPTX MIME types.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'study-materials',
  'study-materials',
  false,
  10485760,
  array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ]
)
on conflict (id) do update
set
  public = false,
  file_size_limit = 10485760,
  allowed_mime_types = array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ];

-- 2. Separate owner-scoped RLS policies for study-materials (SELECT, INSERT, UPDATE, DELETE).
-- Drop legacy Trackly study-files policy names to prevent duplicate permissive policies.
drop policy if exists "Users read their own study files" on storage.objects;
drop policy if exists "Users upload their own study files" on storage.objects;
drop policy if exists "Users delete their own study files" on storage.objects;

-- Drop & recreate the four intended Trackly policies.
drop policy if exists "Users read own study materials" on storage.objects;
create policy "Users read own study materials" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'study-materials'
    and auth.uid() is not null
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users upload own study materials" on storage.objects;
create policy "Users upload own study materials" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'study-materials'
    and auth.uid() is not null
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users update own study materials" on storage.objects;
create policy "Users update own study materials" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'study-materials'
    and auth.uid() is not null
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'study-materials'
    and auth.uid() is not null
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users delete own study materials" on storage.objects;
create policy "Users delete own study materials" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'study-materials'
    and auth.uid() is not null
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- 3. Atomic server-side daily upload quota tracking (FIXED limit = 4/day; no caller param).
create table if not exists public.study_upload_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  usage_date date not null default (pg_catalog.timezone('utc', pg_catalog.now()))::date,
  upload_count integer not null default 0,
  primary key (user_id, usage_date)
);

-- Compatibility check if study_upload_usage existed before this migration without the bound.
do $$
begin
  if not exists (
    select 1
    from pg_catalog.pg_constraint
    where conname = 'study_upload_usage_upload_count_check'
      and conrelid = 'public.study_upload_usage'::regclass
  ) then
    alter table public.study_upload_usage
      add constraint study_upload_usage_upload_count_check
      check (upload_count >= 0 and upload_count <= 4);
  end if;
end $$;

alter table public.study_upload_usage enable row level security;
revoke insert, update, delete on table public.study_upload_usage from public, anon, authenticated;

drop policy if exists "Users read own upload usage" on public.study_upload_usage;
create policy "Users read own upload usage" on public.study_upload_usage
  for select to authenticated
  using (auth.uid() = user_id);

drop function if exists public.consume_study_upload_quota(integer);

create or replace function public.consume_study_upload_quota()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit constant integer := 4;
  v_uid uuid := auth.uid();
  v_today date := (pg_catalog.timezone('utc', pg_catalog.now()))::date;
  v_count integer;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  insert into public.study_upload_usage (user_id, usage_date, upload_count)
  values (v_uid, v_today, 1)
  on conflict (user_id, usage_date) do update
    set upload_count = public.study_upload_usage.upload_count + 1
    where public.study_upload_usage.upload_count < v_limit
  returning upload_count into v_count;

  return v_count is not null;
end;
$$;

revoke all on function public.consume_study_upload_quota() from public, anon;
grant execute on function public.consume_study_upload_quota() to authenticated;

-- 4. Distributed AI rate-limit table & atomic RPC (20 requests / minute per user).
create table if not exists public.ai_rate_limits (
  user_id uuid not null references auth.users(id) on delete cascade,
  window_start timestamptz not null,
  request_count integer not null default 0 check (request_count >= 0),
  primary key (user_id, window_start)
);

alter table public.ai_rate_limits enable row level security;
revoke all on table public.ai_rate_limits from public, anon, authenticated;

create or replace function public.check_ai_rate_limit()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit constant integer := 20;
  v_uid uuid := auth.uid();
  v_window timestamptz := pg_catalog.date_trunc('minute', pg_catalog.now());
  v_count integer;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  insert into public.ai_rate_limits (user_id, window_start, request_count)
  values (v_uid, v_window, 1)
  on conflict (user_id, window_start) do update
    set request_count = public.ai_rate_limits.request_count + 1
    where public.ai_rate_limits.request_count < v_limit
  returning request_count into v_count;

  return v_count is not null;
end;
$$;

revoke all on function public.check_ai_rate_limit() from public, anon;
grant execute on function public.check_ai_rate_limit() to authenticated;

-- 5. Persistent welcome email idempotency table & atomic claim RPC.
create table if not exists public.welcome_email_events (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  claimed_at timestamptz not null default pg_catalog.now()
);

alter table public.welcome_email_events enable row level security;
revoke all on table public.welcome_email_events from public, anon, authenticated;

create or replace function public.claim_welcome_email()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_inserted integer;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select u.email into v_email
  from auth.users u
  where u.id = v_uid;

  if v_email is null then
    return false;
  end if;

  insert into public.welcome_email_events (user_id, email)
  values (v_uid, v_email)
  on conflict (user_id) do nothing;

  get diagnostics v_inserted = row_count;
  return v_inserted = 1;
end;
$$;

revoke all on function public.claim_welcome_email() from public, anon;
grant execute on function public.claim_welcome_email() to authenticated;
