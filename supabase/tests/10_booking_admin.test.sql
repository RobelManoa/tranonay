-- Réservations : fonctions d'administration (valider, refuser, annuler, rembourser, déplacer, note).
begin;

select plan(42);

set local session_replication_role = replica;
delete from public.booking_events;
delete from public.bookings;
delete from public.blocked_dates;
set local session_replication_role = origin;

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'admin@test.local'),
  ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'client@test.local'),
  ('dddddddd-dddd-dddd-dddd-dddddddddddd', 'autre@test.local'),
  ('30000000-0000-0000-0000-000000000003', 'u3@test.local'),
  ('40000000-0000-0000-0000-000000000004', 'u4@test.local');
insert into admins (user_id) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
insert into profiles (user_id, full_name, phone) values
  ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'Client Un', '0341234567'),
  ('dddddddd-dddd-dddd-dddd-dddddddddddd', 'Client Deux', '0329876543'),
  ('30000000-0000-0000-0000-000000000003', 'Client Trois', '0331111111'),
  ('40000000-0000-0000-0000-000000000004', 'Client Quatre', '0322222222');
update booking_settings set mobile_money_number = '0340000000', mobile_money_holder = 'TITULAIRE TEST';

create temp table d as select public.today_mg() as today;
grant select on d to anon, authenticated;
create temp table made (name text primary key, id uuid);
grant all on made to anon, authenticated;

create function pg_temp.book(p_user uuid, p_key text, p_start int, p_end int, p_total int default 400000) returns uuid language sql as $$
  select (public.create_booking(p_user, p_key, jsonb_build_object('formula', 'privatisation', 'start_date', (select today + p_start from d),
    'end_date', (select today + p_end from d), 'slots', jsonb_build_array('jour'), 'quote', '{}'::jsonb, 'total', p_total), '{}'::jsonb) ->> 'id')::uuid
$$;
insert into made values ('b1', pg_temp.book('cccccccc-cccc-cccc-cccc-cccccccccccc', 'a1', 10, 11));
insert into made values ('b2', pg_temp.book('dddddddd-dddd-dddd-dddd-dddddddddddd', 'a2', 20, 20, 200000));
insert into made values ('b3', pg_temp.book('30000000-0000-0000-0000-000000000003', 'a3', 30, 30, 200000));
update bookings set status = 'transfer_declared', declared_at = now() where id in (select id from made where name in ('b1', 'b2'));

-- Droits
set local role anon;
select throws_ok(format($$select public.confirm_booking(%L, 1, null)$$, (select id from made where name = 'b1')), '42501', null, 'anon ne valide rien');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'cccccccc-cccc-cccc-cccc-cccccccccccc', 'role', 'authenticated')::text, true);
select throws_ok(format($$select public.confirm_booking(%L, 120000, null)$$, (select id from made where name = 'b1')), 'P0001', 'Accès refusé.', 'un client ne valide pas son propre paiement');
select throws_ok(format($$select public.cancel_booking(%L, 0, null)$$, (select id from made where name = 'b1')), 'P0001', 'Accès refusé.', 'un client n''appelle pas cancel_booking');
select throws_ok(format($$select public.refuse_booking(%L, null)$$, (select id from made where name = 'b1')), 'P0001', 'Accès refusé.', 'un client n''appelle pas refuse_booking');
select throws_ok(format($$select public.mark_refunded(%L)$$, (select id from made where name = 'b1')), 'P0001', 'Accès refusé.', 'un client n''appelle pas mark_refunded');
select throws_ok(format($$select public.save_booking_note(%L, 'x')$$, (select id from made where name = 'b1')), 'P0001', 'Accès refusé.', 'un client n''écrit pas de note interne');
select throws_ok(format($$select public.reschedule_booking(%L, current_date, current_date, '{}'::jsonb, 1, '{}'::jsonb)$$, (select id from made where name = 'b1')), '42501', null, 'un client n''appelle pas reschedule_booking');
reset role;

-- Administrateur
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'role', 'authenticated')::text, true);
select is((select count(*)::int from bookings), 3, 'l''administrateur lit toutes les réservations');
select throws_ok(format($$select public.confirm_booking(%L, 0, null)$$, (select id from made where name = 'b1')), 'P0001', 'Montant reçu invalide.', 'montant reçu à 0 refusé');
select throws_ok(format($$select public.confirm_booking(%L, 120000, null)$$, (select id from made where name = 'b3')), 'P0001', 'Ce ticket ne peut pas être validé.', 'on ne valide pas un ticket non déclaré');
select lives_ok(format($$select public.confirm_booking(%L, 120000, 'REF-1')$$, (select id from made where name = 'b1')), 'validation du paiement');
select is((select status from bookings where id = (select id from made where name = 'b1')), 'confirmed', 'statut : confirmé');
select is((select amount_received from bookings where id = (select id from made where name = 'b1')), 120000, 'montant reçu enregistré');
select is((select mobile_money_ref from bookings where id = (select id from made where name = 'b1')), 'REF-1', 'référence MVola enregistrée');
select ok((select confirmed_at is not null from bookings where id = (select id from made where name = 'b1')), 'date de validation enregistrée');
select throws_ok(format($$select public.confirm_booking(%L, 120000, null)$$, (select id from made where name = 'b1')), 'P0001', 'Ce ticket ne peut pas être validé.', 'pas de double validation');

-- Refus
select throws_ok(format($$select public.refuse_booking(%L, 'non')$$, (select id from made where name = 'b3')), 'P0001', 'Seul un transfert déclaré peut être refusé.', 'on ne refuse pas un ticket non déclaré');
select lives_ok(format($$select public.refuse_booking(%L, 'Transfert introuvable')$$, (select id from made where name = 'b2')), 'refus d''un transfert déclaré');
select is((select status from bookings where id = (select id from made where name = 'b2')), 'refused', 'statut : refusé');
select is((select status_message from bookings where id = (select id from made where name = 'b2')), 'Transfert introuvable', 'message de refus enregistré');
select is((select count(*)::int from public.get_availability((select today + 20 from d), (select today + 20 from d)) where resource = 'jour'), 0, 'un refus libère les dates');

-- Annulation et remboursement
select throws_ok(format($$select public.cancel_booking(%L, 200000, null)$$, (select id from made where name = 'b1')), 'P0001', 'Les frais dépassent l''acompte reçu.', 'frais supérieurs à l''acompte refusés');
select throws_ok(format($$select public.mark_refunded(%L)$$, (select id from made where name = 'b1')), 'P0001', 'Aucun remboursement à marquer.', 'pas de remboursement avant annulation');
select lives_ok(format($$select public.cancel_booking(%L, 5000, 'Annulation demandée par le client')$$, (select id from made where name = 'b1')), 'annulation avec 5 000 Ar de frais');
select is((select refund_amount from bookings where id = (select id from made where name = 'b1')), 115000, 'remboursement = acompte − frais');
select is((select refund_fee from bookings where id = (select id from made where name = 'b1')), 5000, 'frais enregistrés');
select lives_ok(format($$select public.mark_refunded(%L)$$, (select id from made where name = 'b1')), 'marqué remboursé');
select ok((select refunded_at is not null from bookings where id = (select id from made where name = 'b1')), 'date de remboursement enregistrée');
select throws_ok(format($$select public.mark_refunded(%L)$$, (select id from made where name = 'b1')), 'P0001', 'Aucun remboursement à marquer.', 'pas de double remboursement');
select throws_ok(format($$select public.cancel_booking(%L, 0, null)$$, (select id from made where name = 'b1')), 'P0001', 'Ce ticket ne peut pas être annulé.', 'on n''annule pas deux fois');

-- Rétablir un ticket expiré : seulement si les dates sont libres
reset role;
update bookings set hold_expires_at = now() - interval '1 minute' where id = (select id from made where name = 'b3');
select public.expire_holds();
select is((select status from bookings where id = (select id from made where name = 'b3')), 'expired', 'b3 a expiré');
insert into made values ('b4', pg_temp.book('40000000-0000-0000-0000-000000000004', 'a4', 30, 30, 200000));
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'role', 'authenticated')::text, true);
select throws_ok(format($$select public.confirm_booking(%L, 60000, null)$$, (select id from made where name = 'b3')), 'P0001', 'Date déjà prise.', 'rétablir est refusé si les dates sont reprises');
select lives_ok(format($$select public.cancel_booking(%L, 0, null)$$, (select id from made where name = 'b4')), 'le ticket concurrent est annulé');
select lives_ok(format($$select public.confirm_booking(%L, 60000, null)$$, (select id from made where name = 'b3')), 'rétablir fonctionne quand les dates sont libres');

-- Note interne
select lives_ok(format($$select public.save_booking_note(%L, 'Client rappelé')$$, (select id from made where name = 'b3')), 'note interne enregistrée');
select is((select internal_note from bookings where id = (select id from made where name = 'b3')), 'Client rappelé', 'la note est lue par l''administrateur');
reset role;

-- Déplacement (fonction de service)
select lives_ok(format($$select public.reschedule_booking(%L, %L, %L, jsonb_build_object('lines', '[]'::jsonb), 250000, '{}'::jsonb)$$,
  (select id from made where name = 'b3'), (select today + 40 from d), (select today + 40 from d)), 'déplacement d''une réservation confirmée');
select is((select start_date from bookings where id = (select id from made where name = 'b3')), (select today + 40 from d), 'nouvelle date de début');
select is((select amount_received from bookings where id = (select id from made where name = 'b3')), 60000, 'l''acompte reçu n''est pas modifié');


-- Rafraîchissement (expiration des retenues) à l'ouverture de l'écran d'administration
reset role;
update bookings set hold_expires_at = now() - interval '1 minute' where id = (select id from made where name = 'b4');
update bookings set status = 'awaiting_transfer' where id = (select id from made where name = 'b4');
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'cccccccc-cccc-cccc-cccc-cccccccccccc', 'role', 'authenticated')::text, true);
select throws_ok($$select public.refresh_bookings()$$, 'P0001', 'Accès refusé.', 'un client ne rafraîchit pas les réservations');
select set_config('request.jwt.claims', json_build_object('sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'role', 'authenticated')::text, true);
select lives_ok($$select public.refresh_bookings()$$, 'l''administrateur rafraîchit les réservations');
select is((select status from bookings where id = (select id from made where name = 'b4')), 'expired', 'la retenue écoulée est marquée expirée');
reset role;

select * from finish();
rollback;
