create table products (
  product_id text primary key,
  name text not null,
  brand text,
  category text,
  barcodes text[] not null,
  sell_options jsonb not null,
  cost_centavos int,
  reorder_level int not null,
  age_restricted boolean not null,
  active boolean not null,
  photo_id text,
  updated_by uuid not null references users (id),
  updated_at timestamptz not null,
  updated_seq bigint not null
);

create table stock (
  product_id text primary key,
  pieces int not null default 0,
  counted_at timestamptz,
  count_id text
);

create table stock_movements (
  event_seq bigint not null,
  line int not null,
  product_id text not null,
  delta int not null,
  at timestamptz not null,
  sale_id text,
  is_void boolean not null default false,
  primary key (event_seq, line)
);
create index stock_movements_product_idx on stock_movements (product_id, at);
create index stock_movements_sale_idx on stock_movements (sale_id) where sale_id is not null;

create function add_movement(
  p_seq bigint, p_line int, p_product text, p_delta int,
  p_at timestamptz, p_sale text, p_void boolean
) returns void as $$
begin
  insert into stock_movements values (p_seq, p_line, p_product, p_delta, p_at, p_sale, p_void);
  insert into stock (product_id) values (p_product) on conflict do nothing;
  -- a movement from before the latest count is already part of that count
  update stock set pieces = pieces + p_delta
   where product_id = p_product and (counted_at is null or p_at > counted_at);
end;
$$ language plpgsql;

create function apply_store_event(e events) returns void as $$
declare
  p jsonb := e.payload;
  l record;
begin
  if e.type = 'product.saved' then
    insert into products values (
      p->>'productId', p->>'name', p->>'brand', p->>'category',
      array(select jsonb_array_elements_text(p->'barcodes')), p->'sellOptions',
      (p->>'costCentavos')::int, (p->>'reorderLevel')::int,
      (p->>'ageRestricted')::boolean, (p->>'active')::boolean, p->>'photoId',
      e.user_id, e.occurred_at, e.seq)
    on conflict (product_id) do update set
      name = excluded.name, brand = excluded.brand, category = excluded.category,
      barcodes = excluded.barcodes, sell_options = excluded.sell_options,
      cost_centavos = excluded.cost_centavos, reorder_level = excluded.reorder_level,
      age_restricted = excluded.age_restricted, active = excluded.active,
      photo_id = excluded.photo_id, updated_by = excluded.updated_by,
      updated_at = excluded.updated_at, updated_seq = excluded.updated_seq;

  elsif e.type = 'stock.received' then
    perform add_movement(e.seq, 0, p->>'productId', (p->>'pieces')::int, e.occurred_at, null, false);

  elsif e.type = 'stock.adjusted' then
    perform add_movement(e.seq, 0, p->>'productId', (p->>'deltaPieces')::int, e.occurred_at, null, false);

  elsif e.type = 'sale.created' then
    if not exists (select 1 from stock_movements where sale_id = p->>'saleId') then
      for l in select value v, ordinality n from jsonb_array_elements(p->'lines') with ordinality loop
        perform add_movement(e.seq, l.n::int, l.v->>'productId',
          -((l.v->>'pieces')::int * (l.v->>'qty')::int), e.occurred_at, p->>'saleId', false);
      end loop;
    end if;

  elsif e.type = 'sale.voided' then
    -- only the first void of a sale counts, and only returned items go back
    if coalesce((p->>'returned')::boolean, true) and not exists (
      select 1 from events x where x.type = 'sale.voided'
        and x.payload->>'saleId' = p->>'saleId' and x.seq < e.seq) then
      -- the items come back at the time of the void
      for l in select * from stock_movements where sale_id = p->>'saleId' and not is_void loop
        perform add_movement(e.seq, l.line, l.product_id, -l.delta, e.occurred_at, l.sale_id, true);
      end loop;
    end if;

  elsif e.type = 'stock.counted' then
    insert into stock (product_id) values (p->>'productId') on conflict do nothing;
    update stock s set
      counted_at = e.occurred_at,
      count_id = e.id,
      pieces = (p->>'countedPieces')::int + coalesce(
        (select sum(m.delta) from stock_movements m
          where m.product_id = s.product_id and m.at > e.occurred_at), 0)
     where s.product_id = p->>'productId'
       and (s.counted_at is null or (e.occurred_at, e.id) > (s.counted_at, s.count_id));
  end if;
end;
$$ language plpgsql;

create function apply_new_event() returns trigger as $$
begin
  perform apply_store_event(new);
  return null;
end;
$$ language plpgsql;

create trigger events_fill_store_tables
  after insert on events
  for each row execute function apply_new_event();

create function rebuild_store_tables() returns void as $$
declare
  e events;
begin
  delete from products;
  delete from stock;
  delete from stock_movements;
  for e in select * from events order by seq loop
    perform apply_store_event(e);
  end loop;
end;
$$ language plpgsql;
