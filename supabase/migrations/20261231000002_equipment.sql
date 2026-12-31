-- Matériel du lieu : inventaire par type, réparti par emplacement (rez-de-chaussée, étages…).
-- Comme pour les boissons, la quantité n'est jamais stockée : elle se déduit d'un journal en ajout seul,
-- écrit uniquement par les fonctions ci-dessous. Le matériel ne peut jamais devenir négatif.

create table public.equipment_locations (
  id       bigint generated always as identity primary key,
  name     text not null check (char_length(btrim(name)) between 1 and 60),
  position integer not null default 0,
  active   boolean not null default true
);
create unique index equipment_locations_name_key on public.equipment_locations (lower(btrim(name)));

insert into public.equipment_locations (name, position) values
  ('Rez-de-chaussée', 0),
  ('1er étage', 1),
  ('2e étage', 2);

create table public.equipment_items (
  id                bigint generated always as identity primary key,
  name              text not null check (char_length(btrim(name)) between 1 and 80),
  category          text not null default 'Autres' check (char_length(btrim(category)) between 1 and 60),
  replacement_value integer check (replacement_value between 0 and 100000000),
  active            boolean not null default true,
  created_at        timestamptz not null default now()
);
create unique index equipment_items_name_key on public.equipment_items (lower(btrim(name)));

create table public.equipment_movements (
  id          bigint generated always as identity primary key,
  item_id     bigint not null references public.equipment_items (id) on delete restrict,
  location_id bigint not null references public.equipment_locations (id) on delete restrict,
  kind        text not null check (kind in ('add', 'breakage', 'loss', 'move', 'count')),
  quantity    integer not null check (quantity <> 0),
  day         date not null,
  note        text,
  transfer_id uuid,
  created_at  timestamptz not null default now()
);
create index equipment_movements_item_idx on public.equipment_movements (item_id, location_id);

create trigger equipment_movements_no_change
  before update or delete on public.equipment_movements
  for each row execute function public.append_only_guard();
create trigger equipment_movements_no_truncate
  before truncate on public.equipment_movements
  for each statement execute function public.append_only_guard();

alter table public.equipment_locations enable row level security;
alter table public.equipment_items enable row level security;
alter table public.equipment_movements enable row level security;

create policy equipment_locations_admin_all on public.equipment_locations
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy equipment_items_admin_all on public.equipment_items
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy equipment_movements_admin_select on public.equipment_movements
  for select to authenticated using (public.is_admin());

revoke all on public.equipment_locations, public.equipment_items, public.equipment_movements from anon;
revoke all on public.equipment_movements from authenticated;
grant select on public.equipment_movements to authenticated;

create view public.equipment_stock with (security_invoker = true) as
  select item_id, location_id, sum(quantity)::integer as quantity
  from public.equipment_movements
  group by item_id, location_id
  having sum(quantity) <> 0;
revoke all on public.equipment_stock from anon;
grant select on public.equipment_stock to authenticated;

-- Verrouille l'article et vérifie l'emplacement ; p_require_active refuse un article ou un emplacement désactivé.
create function public.equipment_prepare(p_item_id bigint, p_location_id bigint, p_require_active boolean)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_item_active boolean;
  v_location_active boolean;
begin
  select active into v_item_active from public.equipment_items where id = p_item_id for update;
  if not found then
    raise exception 'Article introuvable.';
  end if;
  select active into v_location_active from public.equipment_locations where id = p_location_id;
  if not found then
    raise exception 'Emplacement introuvable.';
  end if;
  if p_require_active and not v_item_active then
    raise exception 'Cet article est désactivé.';
  end if;
  if p_require_active and not v_location_active then
    raise exception 'Cet emplacement n''est plus utilisé.';
  end if;
end;
$$;

create function public.equipment_available(p_item_id bigint, p_location_id bigint) returns integer
language sql
stable
set search_path = ''
as $$
  select coalesce(sum(quantity), 0)::integer from public.equipment_movements
  where item_id = p_item_id and location_id = p_location_id
$$;

create function public.equipment_assert_available(p_item_id bigint, p_location_id bigint, p_quantity integer) returns void
language plpgsql
set search_path = ''
as $$
declare
  v_available integer := public.equipment_available(p_item_id, p_location_id);
begin
  if p_quantity > v_available then
    raise exception 'Il n''y a que % à cet endroit.', v_available;
  end if;
end;
$$;

-- Crée un article et son stock de départ : p_quantities = [{"location_id": 1, "quantity": 80}, …].
create function public.create_equipment_item(p_name text, p_category text, p_replacement_value integer, p_quantities jsonb)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id bigint;
  rec record;
  v_location_active boolean;
begin
  perform public.stock_assert_admin();
  if p_quantities is null or jsonb_typeof(p_quantities) <> 'array' then
    raise exception 'Quantité invalide.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_quantities) e
    where jsonb_typeof(e) <> 'object'
      or coalesce(e->>'location_id', '') !~ '^[0-9]{1,15}$'
      or coalesce(e->>'quantity', '') !~ '^([0-9]{1,6}|1000000)$'
  ) then
    raise exception 'Quantité invalide.';
  end if;
  if (select count(*) <> count(distinct (e->>'location_id')::bigint) from jsonb_array_elements(p_quantities) e) then
    raise exception 'Emplacement en double.';
  end if;

  insert into public.equipment_items (name, category, replacement_value)
  values (p_name, coalesce(nullif(btrim(p_category), ''), 'Autres'), p_replacement_value)
  returning id into v_id;

  for rec in
    select (e->>'location_id')::bigint as location_id, (e->>'quantity')::integer as quantity
    from jsonb_array_elements(p_quantities) e
    order by 1
  loop
    select active into v_location_active from public.equipment_locations where id = rec.location_id;
    if not found then
      raise exception 'Emplacement introuvable.';
    end if;
    if not v_location_active then
      raise exception 'Cet emplacement n''est plus utilisé.';
    end if;
    if rec.quantity > 0 then
      insert into public.equipment_movements (item_id, location_id, kind, quantity, day, note)
      values (v_id, rec.location_id, 'add', rec.quantity, public.today_mg(), 'Stock initial');
    end if;
  end loop;
  return v_id;
end;
$$;

create function public.add_equipment(p_item_id bigint, p_location_id bigint, p_quantity integer, p_day date, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.stock_assert_admin();
  if p_quantity is null or p_quantity < 1 or p_quantity > 1000000 then
    raise exception 'Quantité invalide.';
  end if;
  perform public.stock_assert_day(p_day);
  perform public.equipment_prepare(p_item_id, p_location_id, true);
  insert into public.equipment_movements (item_id, location_id, kind, quantity, day, note)
  values (p_item_id, p_location_id, 'add', p_quantity, p_day, nullif(btrim(p_note), ''));
end;
$$;

create function public.remove_equipment(p_item_id bigint, p_location_id bigint, p_quantity integer, p_kind text, p_day date, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.stock_assert_admin();
  if p_quantity is null or p_quantity < 1 or p_quantity > 1000000 then
    raise exception 'Quantité invalide.';
  end if;
  if p_kind is null or p_kind not in ('breakage', 'loss') then
    raise exception 'Type de retrait invalide.';
  end if;
  perform public.stock_assert_day(p_day);
  perform public.equipment_prepare(p_item_id, p_location_id, false);
  perform public.equipment_assert_available(p_item_id, p_location_id, p_quantity);
  insert into public.equipment_movements (item_id, location_id, kind, quantity, day, note)
  values (p_item_id, p_location_id, p_kind, -p_quantity, p_day, nullif(btrim(p_note), ''));
end;
$$;

create function public.move_equipment(p_item_id bigint, p_from bigint, p_to bigint, p_quantity integer, p_day date, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_transfer uuid := gen_random_uuid();
begin
  perform public.stock_assert_admin();
  if p_quantity is null or p_quantity < 1 or p_quantity > 1000000 then
    raise exception 'Quantité invalide.';
  end if;
  perform public.stock_assert_day(p_day);
  if p_from is not distinct from p_to then
    raise exception 'Choisissez deux emplacements différents.';
  end if;
  perform public.equipment_prepare(p_item_id, p_from, false);
  perform public.equipment_prepare(p_item_id, p_to, true);
  perform public.equipment_assert_available(p_item_id, p_from, p_quantity);
  insert into public.equipment_movements (item_id, location_id, kind, quantity, day, note, transfer_id)
  values (p_item_id, p_from, 'move', -p_quantity, p_day, nullif(btrim(p_note), ''), v_transfer),
         (p_item_id, p_to, 'move', p_quantity, p_day, nullif(btrim(p_note), ''), v_transfer);
end;
$$;

-- Inventaire : la quantité saisie est la quantité constatée à cet emplacement ; renvoie l'écart.
create function public.count_equipment(p_item_id bigint, p_location_id bigint, p_counted integer, p_day date, p_note text default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gap integer;
begin
  perform public.stock_assert_admin();
  if p_counted is null or p_counted < 0 or p_counted > 1000000 then
    raise exception 'Quantité invalide.';
  end if;
  perform public.stock_assert_day(p_day);
  perform public.equipment_prepare(p_item_id, p_location_id, false);
  v_gap := p_counted - public.equipment_available(p_item_id, p_location_id);
  if v_gap <> 0 then
    insert into public.equipment_movements (item_id, location_id, kind, quantity, day, note)
    values (p_item_id, p_location_id, 'count', v_gap, p_day, nullif(btrim(p_note), ''));
  end if;
  return v_gap;
end;
$$;

revoke all on function public.create_equipment_item(text, text, integer, jsonb) from public, anon;
revoke all on function public.add_equipment(bigint, bigint, integer, date, text) from public, anon;
revoke all on function public.remove_equipment(bigint, bigint, integer, text, date, text) from public, anon;
revoke all on function public.move_equipment(bigint, bigint, bigint, integer, date, text) from public, anon;
revoke all on function public.count_equipment(bigint, bigint, integer, date, text) from public, anon;
revoke all on function public.equipment_prepare(bigint, bigint, boolean) from public, anon, authenticated;
revoke all on function public.equipment_available(bigint, bigint) from public, anon, authenticated;
revoke all on function public.equipment_assert_available(bigint, bigint, integer) from public, anon, authenticated;
grant execute on function public.create_equipment_item(text, text, integer, jsonb) to authenticated;
grant execute on function public.add_equipment(bigint, bigint, integer, date, text) to authenticated;
grant execute on function public.remove_equipment(bigint, bigint, integer, text, date, text) to authenticated;
grant execute on function public.move_equipment(bigint, bigint, bigint, integer, date, text) to authenticated;
grant execute on function public.count_equipment(bigint, bigint, integer, date, text) to authenticated;
