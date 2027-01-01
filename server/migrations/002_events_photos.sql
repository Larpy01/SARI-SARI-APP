create table events (
  seq bigserial primary key,
  id text not null unique,
  device_id text not null references devices (id),
  user_id uuid not null references users (id),
  device_seq int not null,
  type text not null,
  payload jsonb not null,
  occurred_at timestamptz not null,
  received_at timestamptz not null default now()
);
create index events_product_idx on events ((payload->>'productId'), seq desc)
  where type = 'product.saved';

create function forbid_event_change() returns trigger as $$
begin
  raise exception 'events cannot be changed or deleted';
end;
$$ language plpgsql;

create trigger events_append_only
  before update or delete on events
  for each row execute function forbid_event_change();

create table photos (
  id text primary key,
  uploaded_by uuid not null references users (id),
  bytes int not null,
  data bytea not null,
  created_at timestamptz not null default now()
);
