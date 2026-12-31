-- Réservations : réglages, réservations, journal, blocages, disponibilités et fonctions côté client / service.
-- Le prix est calculé par la fonction Netlify (clé service) ; ces fonctions ne le recalculent pas, elles le figent.
-- Ressources : « jour » et « nuit » (capacité 1), « room:<id> » (capacité = quantité de la fiche, 1 par défaut),
-- « all » (blocage de toute la journée).

create table public.booking_settings (
  id                    integer primary key default 1 check (id = 1),
  deposit_percent       integer not null default 30 check (deposit_percent between 1 and 100),
  hold_minutes          integer not null default 120 check (hold_minutes between 5 and 1440),
  ticket_prefix         text not null default 'CLT' check (ticket_prefix ~ '^[A-Z]{1,6}$'),
  mobile_money_number   text check (mobile_money_number is null or mobile_money_number ~ '^[0-9]{9,15}$'),
  mobile_money_holder   text check (mobile_money_holder is null or char_length(btrim(mobile_money_holder)) between 1 and 80),
  cancellation_policy   text not null default $policy$L'acompte (30 % du total) confirme votre réservation. Vous pouvez demander l'annulation et le remboursement de votre acompte depuis « Mes réservations », au plus tard 2 jours avant la date de début (exemple : pour une réservation le 20, la demande doit être faite au plus tard le 18). Si la demande est faite à temps, l'acompte est remboursé par MVola, moins les frais de transfert MVola, sur le numéro qui a envoyé le paiement, dans un délai de 7 jours. Si la demande est faite moins de 2 jours avant la date de début, ou si vous ne vous présentez pas, l'acompte n'est pas remboursé. Si Tranonay doit annuler votre réservation, l'acompte est remboursé en totalité. Un ticket dont l'acompte n'est pas envoyé dans les 2 heures est libéré automatiquement.$policy$,
  receipt_company_name  text,
  receipt_nif           text,
  receipt_stat          text,
  receipt_address       text,
  notification_email    text,
  updated_at            timestamptz not null default now()
);
insert into public.booking_settings (id) values (1);

create sequence public.booking_ticket_seq;

create table public.bookings (
  id                  uuid primary key default gen_random_uuid(),
  ticket_number       bigint not null unique default nextval('public.booking_ticket_seq'),
  user_id             uuid not null references auth.users (id) on delete restrict,
  formula             text not null check (formula in ('privatisation', 'reception', 'chambre')),
  provider            text check (provider in ('interne', 'externe')),
  start_date          date not null,
  end_date            date not null,
  slots               text[] not null default '{}' check (slots <@ array['jour', 'nuit']),
  guests              integer check (guests is null or guests between 1 and 1000),
  rooms               jsonb not null default '{}'::jsonb,
  couple_packs        integer not null default 0 check (couple_packs between 0 and 20),
  meals               jsonb not null default '{}'::jsonb,
  event_type          text check (char_length(event_type) <= 80),
  contact_name        text not null,
  contact_phone       text not null,
  message             text check (char_length(message) <= 1000),
  quote               jsonb not null default '{}'::jsonb,
  total               integer not null check (total between 1 and 1000000000),
  deposit_percent     integer not null,
  deposit_amount      integer not null check (deposit_amount >= 0),
  idempotency_key     text not null check (char_length(idempotency_key) between 1 and 100),
  status              text not null default 'awaiting_transfer'
                      check (status in ('awaiting_transfer', 'transfer_declared', 'confirmed', 'expired', 'refused', 'cancelled')),
  hold_expires_at     timestamptz not null,
  declared_at         timestamptz,
  confirmed_at        timestamptz,
  amount_received     integer check (amount_received is null or amount_received >= 0),
  mobile_money_ref    text,
  status_message      text,
  internal_note       text,
  cancel_requested_at timestamptz,
  refund_eligible     boolean,
  refund_fee          integer check (refund_fee is null or refund_fee >= 0),
  refund_amount       integer check (refund_amount is null or refund_amount >= 0),
  refunded_at         timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  check (end_date >= start_date),
  unique (user_id, idempotency_key)
);
create index bookings_status_idx on public.bookings (status, start_date);
create index bookings_user_idx on public.bookings (user_id, created_at desc);

create table public.booking_events (
  id          bigint generated always as identity primary key,
  booking_id  uuid not null references public.bookings (id) on delete restrict,
  at          timestamptz not null default now(),
  actor       text not null,
  from_status text,
  to_status   text,
  note        text
);
create index booking_events_booking_idx on public.booking_events (booking_id, at);

create trigger booking_events_no_change
  before update or delete on public.booking_events
  for each row execute function public.append_only_guard();
create trigger booking_events_no_truncate
  before truncate on public.booking_events
  for each statement execute function public.append_only_guard();

create table public.blocked_dates (
  id         bigint generated always as identity primary key,
  day        date not null,
  scope      text not null check (scope in ('all', 'jour', 'nuit', 'room')),
  room_id    text check (char_length(room_id) <= 60),
  reason     text check (char_length(reason) <= 200),
  created_at timestamptz not null default now(),
  check ((scope = 'room') = (room_id is not null))
);
create index blocked_dates_day_idx on public.blocked_dates (day);

-- Accès : l'administrateur lit tout ; les écritures passent par les fonctions (sauf blocages et réglages, modifiables par lui).
alter table public.booking_settings enable row level security;
alter table public.bookings enable row level security;
alter table public.booking_events enable row level security;
alter table public.blocked_dates enable row level security;

create policy booking_settings_admin_select on public.booking_settings for select to authenticated using (public.is_admin());
create policy booking_settings_admin_update on public.booking_settings for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy bookings_admin_select on public.bookings for select to authenticated using (public.is_admin());
create policy booking_events_admin_select on public.booking_events for select to authenticated using (public.is_admin());
create policy blocked_dates_admin_all on public.blocked_dates for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

revoke all on public.booking_settings, public.bookings, public.booking_events, public.blocked_dates from anon;
revoke all on public.bookings, public.booking_events from authenticated;
grant select on public.bookings, public.booking_events to authenticated;
-- La RLS ne couvre pas TRUNCATE : on retire les droits par défaut puis on n'accorde que le nécessaire.
revoke all on public.blocked_dates from authenticated;
grant select, insert, update, delete on public.blocked_dates to authenticated;
revoke all on public.booking_settings from authenticated;
grant select, update on public.booking_settings to authenticated;
revoke all on sequence public.booking_ticket_seq from anon, authenticated;

-- Vue des réservations d'un client : sans note interne, référence MVola, identifiants. Lue avec les droits du propriétaire de la vue
-- (volontaire : la table n'est lisible que par l'administrateur), filtrée sur l'utilisateur connecté.
create view public.my_bookings as
select id, ticket_number, formula, provider, start_date, end_date, slots, guests, rooms, couple_packs, meals, event_type,
       contact_name, contact_phone, message, quote, total, deposit_percent, deposit_amount,
       -- Une retenue écoulée apparaît « expirée » tout de suite, sans attendre le passage de expire_holds().
       case when status = 'awaiting_transfer' and hold_expires_at <= now() then 'expired' else status end as status, hold_expires_at,
       declared_at, confirmed_at, amount_received, status_message, cancel_requested_at, refund_eligible, refund_fee,
       refund_amount, refunded_at, created_at
from public.bookings
where user_id = auth.uid();
-- Lecture seule : sans ce revoke, Supabase accorde par défaut INSERT/UPDATE/DELETE sur la vue (qui contournerait la RLS de la table).
revoke all on public.my_bookings from public, anon, authenticated;
grant select on public.my_bookings to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Aides internes (jamais appelables depuis le navigateur)

create function public.booking_assert_admin() returns void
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

create function public.booking_log(p_booking_id uuid, p_actor text, p_from text, p_to text, p_note text) returns void
language sql
set search_path = ''
as $$
  insert into public.booking_events (booking_id, actor, from_status, to_status, note) values (p_booking_id, p_actor, p_from, p_to, p_note);
$$;

-- Libère les dates des tickets dont la retenue est écoulée sans déclaration.
create function public.expire_holds() returns void
language sql
set search_path = ''
as $$
  with expired as (
    update public.bookings set status = 'expired', updated_at = now()
    where status = 'awaiting_transfer' and hold_expires_at <= now()
    returning id
  )
  insert into public.booking_events (booking_id, actor, from_status, to_status, note)
  select id, 'système', 'awaiting_transfer', 'expired', 'Délai de retenue écoulé' from expired;
$$;

-- Ressources occupées par une réservation (jour, ressource, quantité).
create function public.booking_resource_rows(p_formula text, p_start date, p_end date, p_slots text[], p_rooms jsonb)
returns table (day date, resource text, qty integer)
language sql
immutable
set search_path = ''
as $$
  select p_start + i, s, 1
  from generate_series(0, p_end - p_start) i, unnest(p_slots) s
  where p_formula = 'privatisation'
  union all
  select p_start + i, 'jour', 1
  from generate_series(0, p_end - p_start) i
  where p_formula = 'reception'
  union all
  select p_start + i, 'room:' || r.key, r.value::integer
  from generate_series(0, p_end - p_start - 1) i, jsonb_each_text(coalesce(p_rooms, '{}'::jsonb)) r
  where p_formula = 'chambre'
$$;

-- Occupation par jour et par ressource : réservations qui bloquent (retenue en cours, déclarées, confirmées) et blocages.
create function public.booking_usage(p_from date, p_to date, p_exclude uuid default null)
returns table (day date, resource text, used integer)
language sql
stable
set search_path = ''
as $$
  select u.day, u.resource, sum(u.qty)::integer
  from (
    select r.day, r.resource, r.qty
    from public.bookings b
    cross join lateral public.booking_resource_rows(b.formula, b.start_date, b.end_date, b.slots, b.rooms) r
    where (b.status in ('transfer_declared', 'confirmed') or (b.status = 'awaiting_transfer' and b.hold_expires_at > now()))
      and (p_exclude is null or b.id <> p_exclude)
    union all
    select bd.day,
           case bd.scope when 'all' then 'all' when 'room' then 'room:' || bd.room_id else bd.scope end,
           1000
    from public.blocked_dates bd
  ) u
  where u.day between p_from and p_to
  group by u.day, u.resource
$$;

-- Jours déjà pris pour une demande (vide si tout est libre).
create function public.booking_conflicts(p_formula text, p_start date, p_end date, p_slots text[], p_rooms jsonb, p_capacity jsonb, p_exclude uuid default null)
returns date[]
language sql
stable
set search_path = ''
as $$
  with usage as (select * from public.booking_usage(p_start, p_end, p_exclude)),
  req as (select * from public.booking_resource_rows(p_formula, p_start, p_end, p_slots, p_rooms))
  select coalesce(array_agg(distinct req.day order by req.day), '{}'::date[])
  from req
  where coalesce((select sum(u.used) from usage u where u.day = req.day and u.resource in (req.resource, 'all')), 0) + req.qty
        > case when req.resource like 'room:%' then coalesce((p_capacity ->> substr(req.resource, 6))::integer, 1) else 1 end
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- Fonctions côté client

create function public.get_availability(p_from date, p_to date) returns table (day date, resource text, used integer)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 400 then
    raise exception 'Période invalide.';
  end if;
  perform public.expire_holds();
  return query select u.day, u.resource, u.used from public.booking_usage(p_from, p_to) u order by u.day, u.resource;
end;
$$;

create function public.get_booking_info() returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'open', coalesce(btrim(mobile_money_number), '') <> '' and coalesce(btrim(mobile_money_holder), '') <> '',
    'deposit_percent', deposit_percent,
    'hold_minutes', hold_minutes,
    'ticket_prefix', ticket_prefix,
    'mobile_money_number', mobile_money_number,
    'mobile_money_holder', mobile_money_holder,
    'cancellation_policy', cancellation_policy,
    'receipt_company_name', receipt_company_name,
    'receipt_nif', receipt_nif,
    'receipt_stat', receipt_stat,
    'receipt_address', receipt_address
  )
  from public.booking_settings where id = 1
$$;

create function public.declare_transfer(p_booking_id uuid) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  b public.bookings;
begin
  perform public.expire_holds();
  select * into b from public.bookings where id = p_booking_id and user_id = auth.uid() for update;
  if not found then
    raise exception 'Réservation introuvable.';
  end if;
  if b.status = 'expired' then
    raise exception 'Le délai de retenue est écoulé : contactez-nous si vous avez déjà envoyé l''acompte.';
  end if;
  if b.status <> 'awaiting_transfer' then
    raise exception 'Ce ticket ne peut plus être déclaré.';
  end if;
  update public.bookings set status = 'transfer_declared', declared_at = now(), updated_at = now() where id = b.id;
  perform public.booking_log(b.id, 'client', 'awaiting_transfer', 'transfer_declared', 'Transfert déclaré par le client');
end;
$$;

create function public.cancellation_preview(p_booking_id uuid) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  b public.bookings;
begin
  perform public.expire_holds();
  select * into b from public.bookings where id = p_booking_id and user_id = auth.uid();
  if not found then
    raise exception 'Réservation introuvable.';
  end if;
  if b.status = 'awaiting_transfer' then
    return jsonb_build_object('kind', 'release');
  elsif b.status = 'confirmed' then
    return jsonb_build_object('kind', 'request', 'eligible', b.start_date - public.today_mg() >= 2);
  end if;
  raise exception 'Ce ticket ne peut pas être annulé.';
end;
$$;

create function public.request_cancellation(p_booking_id uuid) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  b public.bookings;
  eligible boolean;
begin
  perform public.expire_holds();
  select * into b from public.bookings where id = p_booking_id and user_id = auth.uid() for update;
  if not found then
    raise exception 'Réservation introuvable.';
  end if;
  if b.status = 'awaiting_transfer' then
    update public.bookings set status = 'cancelled', status_message = 'Annulé par le client', updated_at = now() where id = b.id;
    perform public.booking_log(b.id, 'client', 'awaiting_transfer', 'cancelled', 'Ticket annulé par le client avant paiement');
    return jsonb_build_object('status', 'cancelled', 'refund_eligible', false);
  end if;
  if b.status = 'transfer_declared' then
    raise exception 'Votre transfert est en cours de vérification : contactez-nous pour l''annuler.';
  end if;
  if b.status <> 'confirmed' then
    raise exception 'Ce ticket ne peut pas être annulé.';
  end if;
  if b.cancel_requested_at is not null then
    return jsonb_build_object('status', b.status, 'refund_eligible', b.refund_eligible);
  end if;
  eligible := b.start_date - public.today_mg() >= 2;
  update public.bookings set cancel_requested_at = now(), refund_eligible = eligible, updated_at = now() where id = b.id;
  perform public.booking_log(b.id, 'client', 'confirmed', 'confirmed',
    case when eligible then 'Demande d''annulation à temps (remboursement prévu)' else 'Demande d''annulation tardive (pas de remboursement)' end);
  return jsonb_build_object('status', 'confirmed', 'refund_eligible', eligible);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- Fonction de service (appelée par la fonction Netlify avec la clé service_role, après calcul du prix)

create function public.create_booking(p_user_id uuid, p_idempotency_key text, p_booking jsonb, p_capacity jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.booking_settings;
  existing public.bookings;
  prof public.profiles;
  v_formula text := p_booking ->> 'formula';
  v_provider text := p_booking ->> 'provider';
  v_start date := (p_booking ->> 'start_date')::date;
  v_end date := (p_booking ->> 'end_date')::date;
  v_slots text[] := coalesce(array(select jsonb_array_elements_text(coalesce(p_booking -> 'slots', '[]'::jsonb))), '{}');
  v_rooms jsonb := coalesce(p_booking -> 'rooms', '{}'::jsonb);
  v_total integer := (p_booking ->> 'total')::integer;
  v_days date[];
  v_deposit integer;
  new_row public.bookings;
begin
  perform pg_advisory_xact_lock(7001);
  select * into s from public.booking_settings where id = 1;
  if coalesce(btrim(s.mobile_money_number), '') = '' or coalesce(btrim(s.mobile_money_holder), '') = '' then
    raise exception 'Les réservations ne sont pas encore ouvertes.';
  end if;

  select * into existing from public.bookings where user_id = p_user_id and idempotency_key = p_idempotency_key;
  if found then
    if existing.formula <> v_formula or existing.start_date <> v_start or existing.end_date <> v_end
       or existing.slots <> v_slots or existing.rooms <> v_rooms or existing.total <> v_total then
      raise exception 'Cette demande ne correspond plus au ticket déjà créé : modifiez-la puis réessayez.';
    end if;
    return to_jsonb(existing) - 'user_id' - 'idempotency_key' - 'internal_note' - 'mobile_money_ref' - 'updated_at';
  end if;

  perform public.expire_holds();

  if v_formula not in ('privatisation', 'reception', 'chambre') or v_start is null or v_end is null then
    raise exception 'Demande invalide.';
  end if;
  if v_formula = 'reception' and v_provider = 'interne' then
    raise exception 'Réception avec prestataire interne : demandez un devis.';
  end if;
  if v_start < public.today_mg() then
    raise exception 'La date de début est déjà passée.';
  end if;
  if v_end < v_start then
    raise exception 'La date de fin précède la date de début.';
  end if;
  if v_end - v_start + 1 > 30 then
    raise exception 'Une réservation ne peut pas dépasser 30 jours.';
  end if;
  if v_formula = 'privatisation' and coalesce(array_length(v_slots, 1), 0) = 0 then
    raise exception 'Choisissez la journée, la nuitée, ou les deux.';
  end if;
  if v_formula = 'chambre' then
    if v_end = v_start then
      raise exception 'Une chambre se réserve pour au moins une nuit.';
    end if;
    if v_rooms = '{}'::jsonb or exists (select 1 from jsonb_each_text(v_rooms) r where r.value !~ '^[1-9][0-9]?$') then
      raise exception 'Choisissez une chambre.';
    end if;
  end if;
  if v_total is null or v_total < 1 then
    raise exception 'Montant invalide.';
  end if;

  select * into prof from public.profiles where user_id = p_user_id;
  if not found then
    raise exception 'Complétez votre profil (nom et téléphone) avant de réserver.';
  end if;

  if (select count(*) from public.bookings b
      where b.user_id = p_user_id and (b.status = 'transfer_declared' or (b.status = 'awaiting_transfer' and b.hold_expires_at > now()))) >= 2 then
    raise exception 'Vous avez déjà 2 réservations en cours.';
  end if;

  v_days := public.booking_conflicts(v_formula, v_start, v_end, v_slots, v_rooms, coalesce(p_capacity, '{}'::jsonb));
  if coalesce(array_length(v_days, 1), 0) > 0 then
    raise exception 'Date déjà prise.' using detail = array_to_string(v_days, ',');
  end if;

  v_deposit := (ceil(v_total::numeric * s.deposit_percent / 10000) * 100)::integer;

  insert into public.bookings (user_id, formula, provider, start_date, end_date, slots, guests, rooms, couple_packs, meals, event_type,
                               contact_name, contact_phone, message, quote, total, deposit_percent, deposit_amount, idempotency_key,
                               hold_expires_at)
  values (p_user_id, v_formula, nullif(v_provider, ''), v_start, v_end, v_slots, (p_booking ->> 'guests')::integer, v_rooms,
          coalesce((p_booking ->> 'couple_packs')::integer, 0), coalesce(p_booking -> 'meals', '{}'::jsonb),
          nullif(btrim(p_booking ->> 'event_type'), ''), prof.full_name, prof.phone, nullif(btrim(p_booking ->> 'message'), ''),
          coalesce(p_booking -> 'quote', '{}'::jsonb), v_total, s.deposit_percent, v_deposit, p_idempotency_key,
          now() + make_interval(mins => s.hold_minutes))
  returning * into new_row;
  perform public.booking_log(new_row.id, 'client', null, 'awaiting_transfer', 'Ticket créé');
  return to_jsonb(new_row) - 'user_id' - 'idempotency_key' - 'internal_note' - 'mobile_money_ref' - 'updated_at';
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- Droits d'exécution

revoke all on function public.booking_assert_admin() from public, anon, authenticated;
revoke all on function public.booking_log(uuid, text, text, text, text) from public, anon, authenticated;
revoke all on function public.expire_holds() from public, anon, authenticated;
revoke all on function public.booking_resource_rows(text, date, date, text[], jsonb) from public, anon, authenticated;
revoke all on function public.booking_usage(date, date, uuid) from public, anon, authenticated;
revoke all on function public.booking_conflicts(text, date, date, text[], jsonb, jsonb, uuid) from public, anon, authenticated;
revoke all on function public.get_availability(date, date) from public, anon;
revoke all on function public.get_booking_info() from public, anon;
revoke all on function public.declare_transfer(uuid) from public, anon;
revoke all on function public.cancellation_preview(uuid) from public, anon;
revoke all on function public.request_cancellation(uuid) from public, anon;
revoke all on function public.create_booking(uuid, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.get_availability(date, date) to authenticated;
grant execute on function public.get_booking_info() to authenticated;
grant execute on function public.declare_transfer(uuid) to authenticated;
grant execute on function public.cancellation_preview(uuid) to authenticated;
grant execute on function public.request_cancellation(uuid) to authenticated;
grant execute on function public.create_booking(uuid, text, jsonb, jsonb) to service_role;
