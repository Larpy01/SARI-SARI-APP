-- Money and utang, filled from events by the database, like products and stock.
-- The same rules as src/db/money.ts.

-- The lock that pushes take. A sale arriving while this runs waits, so none is missed.
select pg_advisory_xact_lock(7002);

create table customers (
  customer_id text primary key,
  name text not null,
  phone text,
  credit_limit_centavos int,
  active boolean not null,
  updated_seq bigint not null
);

create table money_movements (
  event_seq bigint not null,
  line int not null,
  account text not null,
  delta bigint not null,
  at timestamptz not null,
  sale_id text,
  is_void boolean not null default false,
  primary key (event_seq, line)
);
create index money_movements_account_idx on money_movements (account, at);
create index money_movements_sale_idx on money_movements (sale_id) where sale_id is not null;

create table utang_movements (
  event_seq bigint not null,
  line int not null,
  customer_id text not null,
  delta bigint not null,
  at timestamptz not null,
  sale_id text,
  is_void boolean not null default false,
  primary key (event_seq, line)
);
create index utang_movements_customer_idx on utang_movements (customer_id);
create index utang_movements_sale_idx on utang_movements (sale_id) where sale_id is not null;

create table money_counts (
  account text primary key,
  counted bigint not null,
  counted_at timestamptz not null,
  count_id text not null
);

create function add_money(
  p_seq bigint, p_line int, p_account text, p_delta bigint, p_at timestamptz, p_sale text
) returns void as $$
  insert into money_movements values (p_seq, p_line, p_account, p_delta, p_at, p_sale, false);
$$ language sql;

create function apply_money_event(e events) returns void as $$
declare
  p jsonb := e.payload;
  method text;
  sign int;
  total bigint;
begin
  if e.type = 'sale.created' then
    if not exists (select 1 from money_movements where sale_id = p->>'saleId')
       and not exists (select 1 from utang_movements where sale_id = p->>'saleId') then
      method := p->'payment'->>'method';
      total := (p->>'totalCentavos')::bigint;
      if method = 'cash' then
        perform add_money(e.seq, 0, 'drawer', total, e.occurred_at, p->>'saleId');
      elsif method = 'utang' then
        insert into utang_movements values (e.seq, 0, p->'payment'->>'customerId', total,
          e.occurred_at, p->>'saleId', false);
      elsif p->'payment'->>'wallet' in ('gcash', 'maya') then
        perform add_money(e.seq, 0, p->'payment'->>'wallet', total, e.occurred_at, p->>'saleId');
      end if;
    end if;

  elsif e.type = 'sale.voided' then
    -- only the first void counts; the money goes back whether or not the items did
    if not exists (
      select 1 from events x where x.type = 'sale.voided'
        and x.payload->>'saleId' = p->>'saleId' and x.seq < e.seq) then
      insert into money_movements
        select e.seq, line, account, -delta, e.occurred_at, sale_id, true
          from money_movements where sale_id = p->>'saleId' and not is_void;
      insert into utang_movements
        select e.seq, line, customer_id, -delta, e.occurred_at, sale_id, true
          from utang_movements where sale_id = p->>'saleId' and not is_void;
    end if;

  elsif e.type = 'money.counted' then
    insert into money_counts values
      (p->>'account', (p->>'countedCentavos')::bigint, e.occurred_at, e.id)
    on conflict (account) do update set
      counted = excluded.counted, counted_at = excluded.counted_at, count_id = excluded.count_id
    where (excluded.counted_at, excluded.count_id)
        > (money_counts.counted_at, money_counts.count_id);

  elsif e.type = 'cash.withdrawn' then
    perform add_money(e.seq, 0, 'drawer', -(p->>'amountCentavos')::bigint, e.occurred_at, null);

  elsif e.type = 'cash.entry' then
    sign := case when p->>'direction' = 'in' then 1 else -1 end;
    -- the fee is paid in cash, in both directions
    perform add_money(e.seq, 0, 'drawer',
      sign * (p->>'amountCentavos')::bigint + (p->>'feeCentavos')::bigint, e.occurred_at, null);
    if p->>'wallet' in ('gcash', 'maya') then
      perform add_money(e.seq, 1, p->>'wallet',
        -sign * (p->>'amountCentavos')::bigint, e.occurred_at, null);
    end if;

  elsif e.type = 'load.sale' then
    perform add_money(e.seq, 0, 'drawer', (p->>'priceCentavos')::bigint, e.occurred_at, null);
    perform add_money(e.seq, 1, 'load', -(p->>'faceCentavos')::bigint, e.occurred_at, null);

  elsif e.type = 'load.topup' then
    perform add_money(e.seq, 0, 'load', (p->>'faceCentavos')::bigint, e.occurred_at, null);
    if p->>'paidFrom' <> 'outside' then
      perform add_money(e.seq, 1, p->>'paidFrom', -(p->>'paidCentavos')::bigint,
        e.occurred_at, null);
    end if;

  elsif e.type = 'utang.payment' then
    insert into utang_movements values (e.seq, 0, p->>'customerId',
      -(p->>'amountCentavos')::bigint, e.occurred_at, null, false);
    perform add_money(e.seq, 0, case when p->>'via' = 'cash' then 'drawer' else p->>'via' end,
      (p->>'amountCentavos')::bigint, e.occurred_at, null);

  elsif e.type = 'customer.saved' then
    insert into customers values (p->>'customerId', p->>'name', p->>'phone',
      (p->>'creditLimitCentavos')::int, (p->>'active')::boolean, e.seq)
    on conflict (customer_id) do update set
      name = excluded.name, phone = excluded.phone,
      credit_limit_centavos = excluded.credit_limit_centavos, active = excluded.active,
      updated_seq = excluded.updated_seq;
  end if;
end;
$$ language plpgsql;

create or replace function apply_new_event() returns trigger as $$
begin
  perform apply_store_event(new);
  perform apply_money_event(new);
  return null;
end;
$$ language plpgsql;

create or replace function rebuild_store_tables() returns void as $$
declare
  e events;
begin
  perform pg_advisory_xact_lock(7002);
  delete from products;
  delete from stock;
  delete from stock_movements;
  delete from customers;
  delete from money_movements;
  delete from utang_movements;
  delete from money_counts;
  for e in select * from events order by seq loop
    perform apply_store_event(e);
    perform apply_money_event(e);
  end loop;
end;
$$ language plpgsql;

-- Sales already synced before this migration put their money in too.
do $$
declare
  e events;
begin
  for e in select * from events order by seq loop
    perform apply_money_event(e);
  end loop;
end;
$$;
