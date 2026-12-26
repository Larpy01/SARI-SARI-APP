create extension if not exists pgcrypto;
create extension if not exists citext;

create table users (
  id uuid primary key default gen_random_uuid(),
  username citext not null unique,
  display_name text not null,
  password_hash text not null,
  role text not null check (role in ('owner', 'cashier')),
  active boolean not null default true,
  failed_logins int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  last_login_at timestamptz
);

create table devices (
  id text primary key,
  name text not null,
  revoked boolean not null default false,
  first_seen timestamptz not null default now(),
  last_seen timestamptz,
  last_user_id uuid references users (id)
);

create table sessions (
  token_hash text primary key,
  user_id uuid not null references users (id),
  device_id text not null references devices (id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked boolean not null default false
);
create index sessions_user_idx on sessions (user_id);
create index sessions_device_idx on sessions (device_id);
