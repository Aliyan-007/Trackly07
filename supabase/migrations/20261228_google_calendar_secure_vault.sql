-- Trackly Google Calendar: server-only OAuth state and encrypted token vault.
-- Review and apply manually in Supabase SQL Editor. This file does not deploy anything.
-- No client role receives table access; the Netlify function uses the service role key.

create table if not exists public.google_calendar_oauth_states (
  state_hash text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  encrypted_verifier text not null,
  return_to text not null check (return_to in ('web', 'native')),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default pg_catalog.now()
);

create table if not exists public.google_calendar_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  encrypted_tokens text not null,
  calendar_id text not null default 'primary' check (calendar_id = 'primary'),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

alter table public.google_calendar_oauth_states enable row level security;
alter table public.google_calendar_connections enable row level security;

revoke all on table public.google_calendar_oauth_states from public, anon, authenticated, service_role;
revoke all on table public.google_calendar_connections from public, anon, authenticated, service_role;
grant insert on table public.google_calendar_oauth_states to service_role;
grant select, insert, update, delete on table public.google_calendar_connections to service_role;

-- Atomically consume a state so an OAuth callback cannot be replayed.
create or replace function public.consume_google_calendar_oauth_state(p_state_hash text)
returns table (user_id uuid, encrypted_verifier text, return_to text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.google_calendar_oauth_states%rowtype;
begin
  update public.google_calendar_oauth_states as state
  set consumed_at = pg_catalog.now()
  where state.state_hash = p_state_hash
    and state.consumed_at is null
    and state.expires_at > pg_catalog.now()
  returning state.* into v_row;

  if not found then
    raise exception 'Invalid or expired OAuth state';
  end if;

  return query select v_row.user_id, v_row.encrypted_verifier, v_row.return_to;
end;
$$;

revoke all on function public.consume_google_calendar_oauth_state(text) from public, anon, authenticated, service_role;
grant execute on function public.consume_google_calendar_oauth_state(text) to service_role;
