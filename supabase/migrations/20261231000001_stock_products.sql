-- Boissons vendues : produits, journal de mouvements de stock (en ajout seul) et comptes du jour.
-- Le stock n'est jamais stocké : il se déduit de la somme des mouvements.
-- Toute écriture dans le journal passe par les fonctions ci-dessous (réservées à l'administrateur).

create table public.products (
  id                  bigint generated always as identity primary key,
  name                text not null check (char_length(btrim(name)) between 1 and 80),
  category            text not null default 'Autres' check (char_length(btrim(category)) between 1 and 60),
  unit                text not null default 'unité' check (char_length(btrim(unit)) between 1 and 30),
  sell_price          integer not null check (sell_price between 0 and 100000000),
  low_stock_threshold integer not null default 6 check (low_stock_threshold >= 0),
  active              boolean not null default true,
  position            integer not null default 0,
  created_at          timestamptz not null default now()
);
create unique index products_name_key on public.products (lower(btrim(name)));

create table public.stock_movements (
  id         bigint generated always as identity primary key,
  product_id bigint not null references public.products (id) on delete restrict,
  kind       text not null check (kind in ('restock', 'sale', 'loss', 'count')),
  quantity   integer not null check (quantity <> 0),
  day        date not null,
  note       text,
  created_at timestamptz not null default now()
);
create index stock_movements_product_idx on public.stock_movements (product_id, day);

create table public.sales_days (
  day        date primary key,
  note       text,
  updated_at timestamptz not null default now()
);

create table public.sales_day_items (
  day        date not null references public.sales_days (day) on delete cascade,
  product_id bigint not null references public.products (id) on delete restrict,
  quantity   integer not null check (quantity > 0),
  unit_price integer not null check (unit_price >= 0),
  line_total bigint generated always as (quantity::bigint * unit_price) stored,
  primary key (day, product_id)
);

-- Journal en ajout seul, même pour le propriétaire de la base.
create function public.append_only_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Le journal est en ajout seul.';
end;
$$;

create trigger stock_movements_no_change
  before update or delete on public.stock_movements
  for each row execute function public.append_only_guard();
create trigger stock_movements_no_truncate
  before truncate on public.stock_movements
  for each statement execute function public.append_only_guard();

-- RLS : tout est réservé à l'administrateur ; le journal et les comptes du jour sont lisibles seulement (écriture par fonctions).
alter table public.products enable row level security;
alter table public.stock_movements enable row level security;
alter table public.sales_days enable row level security;
alter table public.sales_day_items enable row level security;

create policy products_admin_all on public.products
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy sales_days_admin_select on public.sales_days
  for select to authenticated using (public.is_admin());
create policy sales_day_items_admin_select on public.sales_day_items
  for select to authenticated using (public.is_admin());
create policy stock_movements_admin_select on public.stock_movements
  for select to authenticated using (public.is_admin());

revoke all on public.products, public.stock_movements, public.sales_days, public.sales_day_items from anon;
revoke all on public.stock_movements, public.sales_days, public.sales_day_items from authenticated;
grant select on public.stock_movements, public.sales_days, public.sales_day_items to authenticated;

create view public.product_stock with (security_invoker = true) as
  select p.id as product_id, coalesce(sum(m.quantity), 0)::integer as quantity
  from public.products p
  left join public.stock_movements m on m.product_id = p.id
  group by p.id;
revoke all on public.product_stock from anon;
grant select on public.product_stock to authenticated;

-- Jour courant à Antananarivo (UTC+3, sans heure d'été).
create function public.today_mg() returns date
language sql
stable
set search_path = ''
as $$ select (now() at time zone 'Indian/Antananarivo')::date $$;

-- Contrôles communs des fonctions d'administration.
create function public.stock_assert_admin() returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Accès refusé.';
  end if;
end;
$$;

create function public.stock_assert_day(p_day date) returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_day is null or p_day > public.today_mg() then
    raise exception 'Cette date est dans le futur.';
  end if;
end;
$$;

-- Écrit un mouvement signé après verrouillage du produit (réception, perte).
create function public.stock_add_movement(p_product_id bigint, p_kind text, p_quantity integer, p_day date, p_note text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform public.stock_assert_admin();
  if p_quantity is null or p_quantity < 1 or p_quantity > 1000000 then
    raise exception 'Quantité invalide.';
  end if;
  perform public.stock_assert_day(p_day);
  perform 1 from public.products where id = p_product_id for update;
  if not found then
    raise exception 'Produit introuvable.';
  end if;
  insert into public.stock_movements (product_id, kind, quantity, day, note)
  values (p_product_id, p_kind, case when p_kind = 'restock' then p_quantity else -p_quantity end, p_day, nullif(btrim(p_note), ''));
end;
$$;

create function public.receive_stock(p_product_id bigint, p_quantity integer, p_day date, p_note text default null)
returns void
language sql
security definer
set search_path = ''
as $$ select public.stock_add_movement(p_product_id, 'restock', p_quantity, p_day, p_note) $$;

create function public.record_loss(p_product_id bigint, p_quantity integer, p_day date, p_note text default null)
returns void
language sql
security definer
set search_path = ''
as $$ select public.stock_add_movement(p_product_id, 'loss', p_quantity, p_day, p_note) $$;

-- Inventaire : la quantité saisie est le stock constaté ; renvoie l'écart (constaté − théorique).
create function public.record_count(p_product_id bigint, p_counted integer, p_note text default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_theoretical integer;
  v_gap integer;
begin
  perform public.stock_assert_admin();
  if p_counted is null or p_counted < 0 or p_counted > 1000000 then
    raise exception 'Quantité invalide.';
  end if;
  perform 1 from public.products where id = p_product_id for update;
  if not found then
    raise exception 'Produit introuvable.';
  end if;
  select coalesce(sum(quantity), 0) into v_theoretical from public.stock_movements where product_id = p_product_id;
  v_gap := p_counted - v_theoretical;
  if v_gap <> 0 then
    insert into public.stock_movements (product_id, kind, quantity, day, note)
    values (p_product_id, 'count', v_gap, public.today_mg(), nullif(btrim(p_note), ''));
  end if;
  return v_gap;
end;
$$;

-- Comptes du jour : remplace les lignes de la journée et n'écrit que l'écart avec la saisie précédente.
-- p_items = [{"product_id": 1, "quantity": 3}, …] ; un produit absent ou à 0 est retiré de la journée.
create function public.save_sales_day(p_day date, p_items jsonb, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  rec record;
  v_old_qty integer;
  v_old_price integer;
  v_diff integer;
  v_product public.products;
begin
  perform public.stock_assert_admin();
  perform public.stock_assert_day(p_day);

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Quantité invalide.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) e
    where jsonb_typeof(e) <> 'object'
      or coalesce(e->>'product_id', '') !~ '^[0-9]{1,15}$'
      or coalesce(e->>'quantity', '') !~ '^([0-9]{1,6}|1000000)$'
  ) then
    raise exception 'Quantité invalide.';
  end if;
  if (select count(*) <> count(distinct (e->>'product_id')::bigint) from jsonb_array_elements(p_items) e) then
    raise exception 'Produit en double.';
  end if;

  insert into public.sales_days (day, note, updated_at)
  values (p_day, nullif(btrim(p_note), ''), now())
  on conflict (day) do update set note = excluded.note, updated_at = now();

  for rec in
    with new_items as (
      select (e->>'product_id')::bigint as pid, (e->>'quantity')::integer as qty
      from jsonb_array_elements(p_items) e
    ),
    all_ids as (
      select pid from new_items
      union
      select product_id from public.sales_day_items where day = p_day
    )
    select a.pid, coalesce(n.qty, 0) as new_qty
    from all_ids a
    left join new_items n on n.pid = a.pid
    order by a.pid
  loop
    select * into v_product from public.products where id = rec.pid for update;
    if not found then
      raise exception 'Produit introuvable.';
    end if;

    select quantity, unit_price into v_old_qty, v_old_price
    from public.sales_day_items where day = p_day and product_id = rec.pid;
    v_old_qty := coalesce(v_old_qty, 0);
    v_diff := rec.new_qty - v_old_qty;

    if v_old_qty = 0 and rec.new_qty > 0 and not v_product.active then
      raise exception 'Ce produit est désactivé.';
    end if;

    if rec.new_qty = 0 then
      delete from public.sales_day_items where day = p_day and product_id = rec.pid;
    elsif v_diff <> 0 then
      insert into public.sales_day_items (day, product_id, quantity, unit_price)
      values (p_day, rec.pid, rec.new_qty, v_product.sell_price)
      on conflict (day, product_id) do update set quantity = excluded.quantity, unit_price = excluded.unit_price;
    end if;

    if v_diff <> 0 then
      insert into public.stock_movements (product_id, kind, quantity, day)
      values (rec.pid, 'sale', -v_diff, p_day);
    end if;
  end loop;
end;
$$;

-- Les fonctions ne sont appelables que par un utilisateur connecté (le contrôle administrateur est dans chacune).
revoke all on function public.receive_stock(bigint, integer, date, text) from public, anon;
revoke all on function public.record_loss(bigint, integer, date, text) from public, anon;
revoke all on function public.record_count(bigint, integer, text) from public, anon;
revoke all on function public.save_sales_day(date, jsonb, text) from public, anon;
revoke all on function public.stock_add_movement(bigint, text, integer, date, text) from public, anon, authenticated;
revoke all on function public.stock_assert_admin() from public, anon, authenticated;
revoke all on function public.stock_assert_day(date) from public, anon, authenticated;
revoke all on function public.append_only_guard() from public, anon, authenticated;
grant execute on function public.receive_stock(bigint, integer, date, text) to authenticated;
grant execute on function public.record_loss(bigint, integer, date, text) to authenticated;
grant execute on function public.record_count(bigint, integer, text) to authenticated;
grant execute on function public.save_sales_day(date, jsonb, text) to authenticated;
grant execute on function public.today_mg() to authenticated;
