-- Réservations : fonctions d'administration (valider, refuser, annuler, rembourser, note) et déplacement (service).
-- Chaque transition suit le cycle de vie de la spec et écrit dans booking_events.

create function public.confirm_booking(p_id uuid, p_amount_received integer, p_ref text default null, p_capacity jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  b public.bookings;
  v_days date[];
begin
  perform public.booking_assert_admin();
  if p_amount_received is null or p_amount_received < 1 or p_amount_received > 1000000000 then
    raise exception 'Montant reçu invalide.';
  end if;
  perform pg_advisory_xact_lock(7001);
  perform public.expire_holds();
  select * into b from public.bookings where id = p_id for update;
  if not found then
    raise exception 'Réservation introuvable.';
  end if;
  if b.status not in ('transfer_declared', 'expired') then
    raise exception 'Ce ticket ne peut pas être validé.';
  end if;
  if b.status = 'expired' then
    v_days := public.booking_conflicts(b.formula, b.start_date, b.end_date, b.slots, b.rooms, coalesce(p_capacity, '{}'::jsonb), b.id);
    if coalesce(array_length(v_days, 1), 0) > 0 then
      raise exception 'Date déjà prise.' using detail = array_to_string(v_days, ',');
    end if;
  end if;
  update public.bookings
  set status = 'confirmed', confirmed_at = now(), amount_received = p_amount_received,
      mobile_money_ref = nullif(btrim(p_ref), ''), updated_at = now()
  where id = b.id;
  perform public.booking_log(b.id, 'administrateur', b.status, 'confirmed',
    case when b.status = 'expired' then 'Ticket rétabli et paiement validé' else 'Paiement validé' end);
end;
$$;

create function public.refuse_booking(p_id uuid, p_message text default null) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  b public.bookings;
begin
  perform public.booking_assert_admin();
  select * into b from public.bookings where id = p_id for update;
  if not found then
    raise exception 'Réservation introuvable.';
  end if;
  if b.status <> 'transfer_declared' then
    raise exception 'Seul un transfert déclaré peut être refusé.';
  end if;
  update public.bookings set status = 'refused', status_message = nullif(btrim(p_message), ''), updated_at = now() where id = b.id;
  perform public.booking_log(b.id, 'administrateur', b.status, 'refused', nullif(btrim(p_message), ''));
end;
$$;

create function public.cancel_booking(p_id uuid, p_refund_fee integer default 0, p_message text default null) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  b public.bookings;
  v_fee integer := coalesce(p_refund_fee, 0);
begin
  perform public.booking_assert_admin();
  if v_fee < 0 then
    raise exception 'Frais invalides.';
  end if;
  select * into b from public.bookings where id = p_id for update;
  if not found then
    raise exception 'Réservation introuvable.';
  end if;
  if b.status not in ('awaiting_transfer', 'transfer_declared', 'confirmed') then
    raise exception 'Ce ticket ne peut pas être annulé.';
  end if;
  if v_fee > coalesce(b.amount_received, 0) then
    raise exception 'Les frais dépassent l''acompte reçu.';
  end if;
  update public.bookings
  set status = 'cancelled', status_message = nullif(btrim(p_message), ''), refund_fee = v_fee,
      refund_amount = coalesce(b.amount_received, 0) - v_fee, updated_at = now()
  where id = b.id;
  perform public.booking_log(b.id, 'administrateur', b.status, 'cancelled', nullif(btrim(p_message), ''));
end;
$$;

create function public.mark_refunded(p_id uuid) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  b public.bookings;
begin
  perform public.booking_assert_admin();
  select * into b from public.bookings where id = p_id for update;
  if not found then
    raise exception 'Réservation introuvable.';
  end if;
  if b.status <> 'cancelled' or coalesce(b.refund_amount, 0) < 1 or b.refunded_at is not null then
    raise exception 'Aucun remboursement à marquer.';
  end if;
  update public.bookings set refunded_at = now(), updated_at = now() where id = b.id;
  perform public.booking_log(b.id, 'administrateur', 'cancelled', 'cancelled', 'Remboursement effectué : ' || b.refund_amount || ' Ar');
end;
$$;

create function public.save_booking_note(p_id uuid, p_note text) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.booking_assert_admin();
  if char_length(coalesce(p_note, '')) > 2000 then
    raise exception 'Note trop longue.';
  end if;
  update public.bookings set internal_note = nullif(btrim(p_note), ''), updated_at = now() where id = p_id;
  if not found then
    raise exception 'Réservation introuvable.';
  end if;
end;
$$;

-- Déplacement : service seulement (le serveur recalcule le devis avec les tarifs du code).
create function public.reschedule_booking(p_id uuid, p_start date, p_end date, p_quote jsonb, p_total integer, p_capacity jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  b public.bookings;
  s public.booking_settings;
  v_days date[];
  v_row public.bookings;
begin
  perform pg_advisory_xact_lock(7001);
  perform public.expire_holds();
  select * into b from public.bookings where id = p_id for update;
  if not found then
    raise exception 'Réservation introuvable.';
  end if;
  if b.status not in ('awaiting_transfer', 'transfer_declared', 'confirmed') then
    raise exception 'Ce ticket ne peut plus être déplacé.';
  end if;
  if p_start is null or p_end is null or p_start < public.today_mg() then
    raise exception 'La date de début est déjà passée.';
  end if;
  if p_end < p_start then
    raise exception 'La date de fin précède la date de début.';
  end if;
  if p_end - p_start + 1 > 30 then
    raise exception 'Une réservation ne peut pas dépasser 30 jours.';
  end if;
  if b.formula = 'chambre' and p_end = p_start then
    raise exception 'Une chambre se réserve pour au moins une nuit.';
  end if;
  if p_total is null or p_total < 1 then
    raise exception 'Montant invalide.';
  end if;
  v_days := public.booking_conflicts(b.formula, p_start, p_end, b.slots, b.rooms, coalesce(p_capacity, '{}'::jsonb), b.id);
  if coalesce(array_length(v_days, 1), 0) > 0 then
    raise exception 'Date déjà prise.' using detail = array_to_string(v_days, ',');
  end if;
  select * into s from public.booking_settings where id = 1;
  update public.bookings
  set start_date = p_start, end_date = p_end, quote = coalesce(p_quote, '{}'::jsonb), total = p_total,
      deposit_amount = (ceil(p_total::numeric * b.deposit_percent / 10000) * 100)::integer, updated_at = now()
  where id = b.id
  returning * into v_row;
  perform public.booking_log(b.id, 'administrateur', b.status, b.status,
    format('Dates déplacées : %s → %s au lieu de %s → %s ; total %s Ar au lieu de %s Ar', p_start, p_end, b.start_date, b.end_date, p_total, b.total));
  return to_jsonb(v_row);
end;
$$;

revoke all on function public.confirm_booking(uuid, integer, text, jsonb) from public, anon;
revoke all on function public.refuse_booking(uuid, text) from public, anon;
revoke all on function public.cancel_booking(uuid, integer, text) from public, anon;
revoke all on function public.mark_refunded(uuid) from public, anon;
revoke all on function public.save_booking_note(uuid, text) from public, anon;
revoke all on function public.reschedule_booking(uuid, date, date, jsonb, integer, jsonb) from public, anon, authenticated;
grant execute on function public.confirm_booking(uuid, integer, text, jsonb) to authenticated;
grant execute on function public.refuse_booking(uuid, text) to authenticated;
grant execute on function public.cancel_booking(uuid, integer, text) to authenticated;
grant execute on function public.mark_refunded(uuid) to authenticated;
grant execute on function public.save_booking_note(uuid, text) to authenticated;
grant execute on function public.reschedule_booking(uuid, date, date, jsonb, integer, jsonb) to service_role;
