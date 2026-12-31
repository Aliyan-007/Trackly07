-- Trackly: persistent welcome-email delivery outbox.
--
-- This is a separate, additive migration. Do not edit or rerun
-- 20261228_study_materials_security.sql as part of this migration.
--
-- The Netlify function is the only caller of these RPCs. It must use the
-- server-only SUPABASE_SERVICE_ROLE_KEY. No browser role can read or write
-- this table or execute these functions directly.
--
-- Delivery is at-least-once, not exactly-once. Resend idempotency keys make
-- retries safe for 24 hours when the key and payload remain identical.

create table if not exists public.welcome_email_deliveries (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_key text not null unique,
  idempotency_key text not null unique,
  recipient text not null,
  display_name text not null default '',
  sender text not null,
  status text not null default 'pending'
    check (status in ('pending', 'sending', 'sent', 'failed')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  max_attempts integer not null default 5 check (max_attempts > 0),
  next_attempt_at timestamptz not null default pg_catalog.now(),
  lease_expires_at timestamptz,
  claim_token uuid,
  provider_id text,
  last_error text,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  sent_at timestamptz,
  unique (user_id)
);

create index if not exists welcome_email_deliveries_claim_idx
  on public.welcome_email_deliveries (status, next_attempt_at, lease_expires_at);

alter table public.welcome_email_deliveries enable row level security;
revoke all on table public.welcome_email_deliveries from public, anon, authenticated, service_role;

-- Create or return the single welcome delivery for a verified Auth user.
-- The recipient and display name are read from auth.users, never from a
-- request body. event_key is stable for JWT retries (jwt:<user-uuid>) and,
-- for a future signed webhook, must be derived from its verified webhook-id.
create or replace function public.enqueue_welcome_email_delivery(
  p_event_key text,
  p_user_id uuid,
  p_sender text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user auth.users%rowtype;
  v_delivery public.welcome_email_deliveries%rowtype;
  v_email text;
  v_name text;
  v_idempotency_key text;
begin
  if p_user_id is null or p_event_key is null or p_sender is null then
    raise exception 'Invalid welcome delivery request' using errcode = '22023';
  end if;

  if pg_catalog.char_length(p_event_key) < 1
    or pg_catalog.char_length(p_event_key) > 180
    or p_event_key !~ '^[A-Za-z0-9][A-Za-z0-9_.:/-]*$' then
    raise exception 'Invalid welcome event key' using errcode = '22023';
  end if;

  if pg_catalog.char_length(p_sender) < 1 or pg_catalog.char_length(p_sender) > 200 then
    raise exception 'Invalid welcome sender' using errcode = '22023';
  end if;

  select * into v_user from auth.users where id = p_user_id;
  if not found then
    raise exception 'Unknown welcome recipient' using errcode = 'P0002';
  end if;

  v_email := pg_catalog.btrim(v_user.email);
  v_name := pg_catalog.left(coalesce(v_user.raw_user_meta_data ->> 'full_name', ''), 80);
  if v_email is null or v_email = '' then
    raise exception 'Authenticated user has no email' using errcode = 'P0002';
  end if;

  v_idempotency_key := 'welcome:' || p_event_key;
  if pg_catalog.char_length(v_idempotency_key) > 256 then
    raise exception 'Welcome idempotency key is too long' using errcode = '22023';
  end if;

  insert into public.welcome_email_deliveries (
    user_id,
    event_key,
    idempotency_key,
    recipient,
    display_name,
    sender
  ) values (
    p_user_id,
    p_event_key,
    v_idempotency_key,
    v_email,
    v_name,
    p_sender
  ) on conflict do nothing;

  select * into v_delivery
  from public.welcome_email_deliveries
  where event_key = p_event_key;

  -- A different event for the same user must not silently reuse the row.
  if not found then
    select * into v_delivery
    from public.welcome_email_deliveries
    where user_id = p_user_id;
  end if;

  if not found then
    raise exception 'Welcome delivery could not be created' using errcode = 'P0001';
  end if;

  if v_delivery.user_id <> p_user_id or v_delivery.event_key <> p_event_key then
    raise exception 'Conflicting welcome delivery event' using errcode = '23505';
  end if;

  -- Do not send to a stale address if the Auth email changed after enqueue.
  if pg_catalog.lower(v_delivery.recipient) <> pg_catalog.lower(v_email) then
    raise exception 'Welcome recipient changed; manual review required' using errcode = '23505';
  end if;

  return pg_catalog.to_jsonb(v_delivery);
end;
$$;

-- Atomically lease one attempt. A crash leaves a lease; after it expires a
-- later request can retry with the same persistent idempotency key.
create or replace function public.claim_welcome_email_delivery(p_delivery_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_delivery public.welcome_email_deliveries%rowtype;
begin
  if p_delivery_id is null then
    raise exception 'Invalid welcome delivery' using errcode = '22023';
  end if;

  select * into v_delivery
  from public.welcome_email_deliveries
  where id = p_delivery_id
  for update;

  if not found then
    raise exception 'Unknown welcome delivery' using errcode = 'P0002';
  end if;

  if v_delivery.status = 'sent' then
    return pg_catalog.jsonb_build_object('action', 'skip', 'reason', 'already_sent');
  end if;

  if v_delivery.status = 'failed' then
    return pg_catalog.jsonb_build_object('action', 'skip', 'reason', 'failed');
  end if;

  if v_delivery.status = 'sending'
    and v_delivery.lease_expires_at is not null
    and v_delivery.lease_expires_at > pg_catalog.now() then
    return pg_catalog.jsonb_build_object('action', 'skip', 'reason', 'in_progress');
  end if;

  if v_delivery.next_attempt_at > pg_catalog.now() then
    return pg_catalog.jsonb_build_object('action', 'skip', 'reason', 'retry_later');
  end if;

  if v_delivery.attempt_count >= v_delivery.max_attempts then
    update public.welcome_email_deliveries
    set status = 'failed', lease_expires_at = null, claim_token = null, updated_at = pg_catalog.now()
    where id = p_delivery_id
    returning * into v_delivery;
    return pg_catalog.jsonb_build_object('action', 'skip', 'reason', 'retry_exhausted');
  end if;

  if v_delivery.status not in ('pending', 'sending') then
    return pg_catalog.jsonb_build_object('action', 'skip', 'reason', 'unsupported_status');
  end if;

  update public.welcome_email_deliveries
  set
    status = 'sending',
    attempt_count = attempt_count + 1,
    claim_token = pg_catalog.gen_random_uuid(),
    lease_expires_at = pg_catalog.now() + interval '5 minutes',
    next_attempt_at = pg_catalog.now(),
    last_error = null,
    updated_at = pg_catalog.now()
  where id = p_delivery_id
  returning * into v_delivery;

  return pg_catalog.jsonb_build_object('action', 'send', 'delivery', pg_catalog.to_jsonb(v_delivery));
end;
$$;

-- Mark a leased attempt sent. The claim token prevents an old invocation from
-- completing a newer lease after a timeout or function restart.
create or replace function public.complete_welcome_email_delivery(
  p_delivery_id uuid,
  p_claim_token uuid,
  p_provider_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_delivery public.welcome_email_deliveries%rowtype;
begin
  if p_delivery_id is null or p_claim_token is null then
    raise exception 'Invalid welcome delivery claim' using errcode = '22023';
  end if;
  if p_provider_id is not null and pg_catalog.char_length(p_provider_id) > 200 then
    raise exception 'Invalid provider response' using errcode = '22023';
  end if;

  select * into v_delivery
  from public.welcome_email_deliveries
  where id = p_delivery_id
  for update;

  if not found then
    raise exception 'Unknown welcome delivery' using errcode = 'P0002';
  end if;

  if v_delivery.status = 'sent' then
    return pg_catalog.to_jsonb(v_delivery);
  end if;

  if v_delivery.status <> 'sending'
    or v_delivery.claim_token is distinct from p_claim_token then
    raise exception 'Stale or invalid welcome delivery claim' using errcode = 'P0001';
  end if;

  update public.welcome_email_deliveries
  set
    status = 'sent',
    provider_id = coalesce(nullif(p_provider_id, ''), provider_id),
    sent_at = pg_catalog.now(),
    lease_expires_at = null,
    claim_token = null,
    last_error = null,
    updated_at = pg_catalog.now()
  where id = p_delivery_id
  returning * into v_delivery;

  return pg_catalog.to_jsonb(v_delivery);
end;
$$;

-- Record a provider failure. Retryable failures return to pending with a
-- backoff; permanent failures remain failed and cannot be claimed again.
create or replace function public.fail_welcome_email_delivery(
  p_delivery_id uuid,
  p_claim_token uuid,
  p_error text,
  p_retryable boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_delivery public.welcome_email_deliveries%rowtype;
begin
  if p_delivery_id is null or p_claim_token is null then
    raise exception 'Invalid welcome delivery claim' using errcode = '22023';
  end if;

  select * into v_delivery
  from public.welcome_email_deliveries
  where id = p_delivery_id
  for update;

  if not found then
    raise exception 'Unknown welcome delivery' using errcode = 'P0002';
  end if;

  if v_delivery.status = 'sent' then
    return pg_catalog.to_jsonb(v_delivery);
  end if;

  if v_delivery.status <> 'sending'
    or v_delivery.claim_token is distinct from p_claim_token then
    raise exception 'Stale or invalid welcome delivery claim' using errcode = 'P0001';
  end if;

  if p_retryable = true and v_delivery.attempt_count < v_delivery.max_attempts then
    update public.welcome_email_deliveries
    set
      status = 'pending',
      next_attempt_at = pg_catalog.now() + (v_delivery.attempt_count * interval '1 second'),
      lease_expires_at = null,
      claim_token = null,
      last_error = pg_catalog.left(coalesce(p_error, 'Delivery failed'), 500),
      updated_at = pg_catalog.now()
    where id = p_delivery_id
    returning * into v_delivery;
  else
    update public.welcome_email_deliveries
    set
      status = 'failed',
      next_attempt_at = pg_catalog.now(),
      lease_expires_at = null,
      claim_token = null,
      last_error = pg_catalog.left(coalesce(p_error, 'Delivery failed'), 500),
      updated_at = pg_catalog.now()
    where id = p_delivery_id
    returning * into v_delivery;
  end if;

  return pg_catalog.to_jsonb(v_delivery);
end;
$$;

-- Least privilege: no direct table access and no public/anon/authenticated
-- function execution. The SQL Editor/migration owner must be a trusted role
-- (normally postgres) because these functions are SECURITY DEFINER.
revoke all on function public.enqueue_welcome_email_delivery(text, uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.claim_welcome_email_delivery(uuid) from public, anon, authenticated, service_role;
revoke all on function public.complete_welcome_email_delivery(uuid, uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.fail_welcome_email_delivery(uuid, uuid, text, boolean) from public, anon, authenticated, service_role;

grant usage on schema public to service_role;
grant execute on function public.enqueue_welcome_email_delivery(text, uuid, text) to service_role;
grant execute on function public.claim_welcome_email_delivery(uuid) to service_role;
grant execute on function public.complete_welcome_email_delivery(uuid, uuid, text) to service_role;
grant execute on function public.fail_welcome_email_delivery(uuid, uuid, text, boolean) to service_role;
