-- Réservations : tables, disponibilités, création de ticket, déclaration, annulation, accès.
begin;

select plan(72);

set local session_replication_role = replica;
delete from public.booking_events;
delete from public.bookings;
delete from public.blocked_dates;
set local session_replication_role = origin;

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'admin@test.local'),
  ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'client@test.local'),
  ('dddddddd-dddd-dddd-dddd-dddddddddddd', 'autre@test.local'),
  ('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', 'sansprofil@test.local'),
  ('30000000-0000-0000-0000-000000000003', 'u3@test.local'),
  ('40000000-0000-0000-0000-000000000004', 'u4@test.local'),
  ('50000000-0000-0000-0000-000000000005', 'u5@test.local');
insert into admins (user_id) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
insert into profiles (user_id, full_name, phone) values
  ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'Client Un', '0341234567'),
  ('dddddddd-dddd-dddd-dddd-dddddddddddd', 'Client Deux', '0329876543'),
  ('30000000-0000-0000-0000-000000000003', 'Client Trois', '0331111111'),
  ('40000000-0000-0000-0000-000000000004', 'Client Quatre', '0322222222'),
  ('50000000-0000-0000-0000-000000000005', 'Client Cinq', '0343333333');

select has_table('public', 'bookings', 'la table bookings existe');
select has_table('public', 'booking_events', 'la table booking_events existe');
select has_table('public', 'blocked_dates', 'la table blocked_dates existe');
select has_table('public', 'booking_settings', 'la table booking_settings existe');
select has_view('public', 'my_bookings', 'la vue my_bookings existe');
select is((select count(*)::int from pg_tables where schemaname = 'public'
  and tablename in ('bookings', 'booking_events', 'blocked_dates', 'booking_settings') and rowsecurity), 4, 'RLS activée sur les quatre tables');
select is((select count(*)::int from booking_settings), 1, 'une seule ligne de réglages');
select is((select deposit_percent from booking_settings), 30, 'acompte par défaut : 30 %');
select is((select hold_minutes from booking_settings), 120, 'retenue par défaut : 120 minutes');

-- Variables de test
create temp table d as select public.today_mg() as today;
grant select on d to authenticated;
create temp table made (name text primary key, id uuid);
grant all on made to authenticated;

-- Réservations fermées tant que le numéro MVola n'est pas saisi
select is((public.get_booking_info() ->> 'open')::boolean, false, 'fermées sans numéro MVola');
select throws_ok($$select public.create_booking('cccccccc-cccc-cccc-cccc-cccccccccccc', 'k0',
  jsonb_build_object('formula', 'privatisation', 'start_date', (select today + 10 from d), 'end_date', (select today + 10 from d),
  'slots', jsonb_build_array('jour'), 'total', 200000, 'quote', '{}'::jsonb), '{}'::jsonb)$$, 'P0001', 'Les réservations ne sont pas encore ouvertes.', 'création refusée tant que fermées');

update booking_settings set mobile_money_number = '0340000000', mobile_money_holder = 'TITULAIRE TEST';
select is((public.get_booking_info() ->> 'open')::boolean, true, 'ouvertes une fois le numéro saisi');

-- Droits
set local role anon;
select throws_ok('select * from bookings', '42501', null, 'anon ne lit pas bookings');
select throws_ok('select * from my_bookings', '42501', null, 'anon ne lit pas my_bookings');
select throws_ok($$select * from public.get_availability(current_date, current_date)$$, '42501', null, 'anon ne lit pas les disponibilités');
select throws_ok($$select public.get_booking_info()$$, '42501', null, 'anon ne lit pas les infos de réservation');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'cccccccc-cccc-cccc-cccc-cccccccccccc', 'role', 'authenticated')::text, true);
select throws_ok($$select public.create_booking('cccccccc-cccc-cccc-cccc-cccccccccccc', 'k', '{}'::jsonb, '{}'::jsonb)$$, '42501', null, 'un client ne peut pas appeler create_booking');
select throws_ok($$insert into bookings (user_id, formula, start_date, end_date, total) values ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'privatisation', current_date, current_date, 1)$$, '42501', null, 'un client n''écrit pas dans bookings');
update booking_settings set deposit_percent = 1;
reset role;
select is((select deposit_percent from booking_settings), 30, 'un client ne modifie pas les réglages');

-- Création nominale (comme le ferait la fonction Netlify avec la clé service)
select lives_ok($$insert into made select 'priv1', (public.create_booking('cccccccc-cccc-cccc-cccc-cccccccccccc', 'k1',
  jsonb_build_object('formula', 'privatisation', 'start_date', (select today + 10 from d), 'end_date', (select today + 11 from d),
  'slots', jsonb_build_array('jour'), 'guests', 20, 'event_type', 'Anniversaire', 'quote', jsonb_build_object('lines', '[]'::jsonb), 'total', 400000),
  '{}'::jsonb) ->> 'id')::uuid$$, 'création d''une privatisation journée sur 2 jours');
select is((select status from bookings where id = (select id from made where name = 'priv1')), 'awaiting_transfer', 'statut initial : en attente de transfert');
select is((select deposit_amount from bookings where id = (select id from made where name = 'priv1')), 120000, 'acompte 30 % de 400 000');
select is((select contact_name from bookings where id = (select id from made where name = 'priv1')), 'Client Un', 'le nom vient du profil');
select is((select contact_phone from bookings where id = (select id from made where name = 'priv1')), '0341234567', 'le téléphone vient du profil');
select ok((select hold_expires_at between now() + interval '119 minutes' and now() + interval '121 minutes' from bookings where id = (select id from made where name = 'priv1')), 'retenue de 2 heures');
select is((select count(*)::int from booking_events where booking_id = (select id from made where name = 'priv1')), 1, 'un événement de création');

-- Idempotence : même clé, même ticket
select is((public.create_booking('cccccccc-cccc-cccc-cccc-cccccccccccc', 'k1',
  jsonb_build_object('formula', 'privatisation', 'start_date', (select today + 10 from d), 'end_date', (select today + 11 from d),
  'slots', jsonb_build_array('jour'), 'quote', '{}'::jsonb, 'total', 400000), '{}'::jsonb) ->> 'id')::uuid,
  (select id from made where name = 'priv1'), 'même clé d''idempotence : même réservation');
select is((select count(*)::int from bookings where user_id = 'cccccccc-cccc-cccc-cccc-cccccccccccc'), 1, 'toujours une seule réservation');

-- Conflits
select throws_ok($$select public.create_booking('dddddddd-dddd-dddd-dddd-dddddddddddd', 'c1',
  jsonb_build_object('formula', 'privatisation', 'start_date', (select today + 11 from d), 'end_date', (select today + 12 from d),
  'slots', jsonb_build_array('jour'), 'quote', '{}'::jsonb, 'total', 400000), '{}'::jsonb)$$, 'P0001', 'Date déjà prise.', 'même créneau jour refusé');
select lives_ok($$select public.create_booking('dddddddd-dddd-dddd-dddd-dddddddddddd', 'c2',
  jsonb_build_object('formula', 'privatisation', 'start_date', (select today + 10 from d), 'end_date', (select today + 10 from d),
  'slots', jsonb_build_array('nuit'), 'quote', '{}'::jsonb, 'total', 200000), '{}'::jsonb)$$, 'la nuitée est libre quand la journée est prise');
select throws_ok($$select public.create_booking('dddddddd-dddd-dddd-dddd-dddddddddddd', 'c3',
  jsonb_build_object('formula', 'reception', 'provider', 'externe', 'start_date', (select today + 10 from d), 'end_date', (select today + 10 from d),
  'quote', '{}'::jsonb, 'total', 150000), '{}'::jsonb)$$, 'P0001', 'Date déjà prise.', 'la réception occupe le créneau jour');
select lives_ok($$select public.create_booking('dddddddd-dddd-dddd-dddd-dddddddddddd', 'c4',
  jsonb_build_object('formula', 'reception', 'provider', 'externe', 'start_date', (select today + 20 from d), 'end_date', (select today + 21 from d),
  'quote', '{}'::jsonb, 'total', 300000), '{}'::jsonb)$$, 'réception externe sur 2 jours libres');

-- Détail des jours pris
create function pg_temp.taken_days() returns text language plpgsql as $f$
declare d text;
begin
  perform public.create_booking('30000000-0000-0000-0000-000000000003', 'c5',
    jsonb_build_object('formula', 'privatisation', 'start_date', (select today + 10 from d), 'end_date', (select today + 12 from d),
    'slots', jsonb_build_array('jour'), 'quote', '{}'::jsonb, 'total', 600000), '{}'::jsonb);
  return 'pas d''erreur';
exception when others then
  get stacked diagnostics d = pg_exception_detail;
  return d;
end $f$;
select is(pg_temp.taken_days(), (select (today + 10)::text || ',' || (today + 11)::text from d), 'le détail liste les jours pris');

-- Chambres : nuit par nuit
select lives_ok($$select public.create_booking('40000000-0000-0000-0000-000000000004', 'r1',
  jsonb_build_object('formula', 'chambre', 'start_date', (select today + 30 from d), 'end_date', (select today + 32 from d),
  'rooms', jsonb_build_object('twin', 1), 'quote', '{}'::jsonb, 'total', 110000), '{}'::jsonb)$$, 'chambre twin pour 2 nuits');
select throws_ok($$select public.create_booking('cccccccc-cccc-cccc-cccc-cccccccccccc', 'r2',
  jsonb_build_object('formula', 'chambre', 'start_date', (select today + 31 from d), 'end_date', (select today + 33 from d),
  'rooms', jsonb_build_object('twin', 1), 'quote', '{}'::jsonb, 'total', 110000), '{}'::jsonb)$$, 'P0001', 'Date déjà prise.', 'la même chambre la nuit du 31 est prise');
select lives_ok($$select public.create_booking('cccccccc-cccc-cccc-cccc-cccccccccccc', 'r3',
  jsonb_build_object('formula', 'chambre', 'start_date', (select today + 32 from d), 'end_date', (select today + 33 from d),
  'rooms', jsonb_build_object('twin', 1), 'quote', '{}'::jsonb, 'total', 55000), '{}'::jsonb)$$, 'le jour de départ d''un séjour est libre (nuits)');

-- Blocages
insert into blocked_dates (day, scope, reason) values ((select today + 40 from d), 'all', 'Travaux');
insert into blocked_dates (day, scope, room_id, reason) values ((select today + 41 from d), 'room', 'double', 'Réparation');
select throws_ok($$select public.create_booking('50000000-0000-0000-0000-000000000005', 'b1',
  jsonb_build_object('formula', 'privatisation', 'start_date', (select today + 40 from d), 'end_date', (select today + 40 from d),
  'slots', jsonb_build_array('nuit'), 'quote', '{}'::jsonb, 'total', 200000), '{}'::jsonb)$$, 'P0001', 'Date déjà prise.', 'un blocage « toute la journée » bloque les créneaux');
select throws_ok($$select public.create_booking('50000000-0000-0000-0000-000000000005', 'b2',
  jsonb_build_object('formula', 'chambre', 'start_date', (select today + 41 from d), 'end_date', (select today + 42 from d),
  'rooms', jsonb_build_object('double', 1), 'quote', '{}'::jsonb, 'total', 45000), '{}'::jsonb)$$, 'P0001', 'Date déjà prise.', 'une chambre bloquée est refusée');

-- Règles de validation
select throws_ok($$select public.create_booking('cccccccc-cccc-cccc-cccc-cccccccccccc', 'v1',
  jsonb_build_object('formula', 'privatisation', 'start_date', (select today - 1 from d), 'end_date', (select today - 1 from d),
  'slots', jsonb_build_array('jour'), 'quote', '{}'::jsonb, 'total', 200000), '{}'::jsonb)$$, 'P0001', 'La date de début est déjà passée.', 'début dans le passé refusé');
select throws_ok($$select public.create_booking('cccccccc-cccc-cccc-cccc-cccccccccccc', 'v2',
  jsonb_build_object('formula', 'privatisation', 'start_date', (select today + 50 from d), 'end_date', (select today + 80 from d),
  'slots', jsonb_build_array('jour'), 'quote', '{}'::jsonb, 'total', 200000), '{}'::jsonb)$$, 'P0001', 'Une réservation ne peut pas dépasser 30 jours.', 'plage de 31 jours refusée');
select throws_ok($$select public.create_booking('cccccccc-cccc-cccc-cccc-cccccccccccc', 'v3',
  jsonb_build_object('formula', 'reception', 'provider', 'interne', 'start_date', (select today + 50 from d), 'end_date', (select today + 50 from d),
  'quote', '{}'::jsonb, 'total', 150000), '{}'::jsonb)$$, 'P0001', 'Réception avec prestataire interne : demandez un devis.', 'réception interne refusée');
select throws_ok($$select public.create_booking('cccccccc-cccc-cccc-cccc-cccccccccccc', 'v4',
  jsonb_build_object('formula', 'privatisation', 'start_date', (select today + 50 from d), 'end_date', (select today + 50 from d),
  'slots', '[]'::jsonb, 'quote', '{}'::jsonb, 'total', 200000), '{}'::jsonb)$$, 'P0001', 'Choisissez la journée, la nuitée, ou les deux.', 'aucun créneau refusé');
select throws_ok($$select public.create_booking('cccccccc-cccc-cccc-cccc-cccccccccccc', 'v5',
  jsonb_build_object('formula', 'chambre', 'start_date', (select today + 50 from d), 'end_date', (select today + 50 from d),
  'rooms', jsonb_build_object('twin', 1), 'quote', '{}'::jsonb, 'total', 55000), '{}'::jsonb)$$, 'P0001', 'Une chambre se réserve pour au moins une nuit.', 'chambre sans nuit refusée');
select throws_ok($$select public.create_booking('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', 'v6',
  jsonb_build_object('formula', 'privatisation', 'start_date', (select today + 50 from d), 'end_date', (select today + 50 from d),
  'slots', jsonb_build_array('jour'), 'quote', '{}'::jsonb, 'total', 200000), '{}'::jsonb)$$, 'P0001', 'Complétez votre profil (nom et téléphone) avant de réserver.', 'profil obligatoire');

-- Deux tickets ouverts au maximum (le client Un en a déjà 2 : priv1 et r3)
select throws_ok($$select public.create_booking('cccccccc-cccc-cccc-cccc-cccccccccccc', 'm1',
  jsonb_build_object('formula', 'privatisation', 'start_date', (select today + 60 from d), 'end_date', (select today + 60 from d),
  'slots', jsonb_build_array('jour'), 'quote', '{}'::jsonb, 'total', 200000), '{}'::jsonb)$$, 'P0001', 'Vous avez déjà 2 réservations en cours.', '3e ticket ouvert refusé');

-- Lecture : chacun ne voit que les siennes, sans données personnelles dans les disponibilités
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'cccccccc-cccc-cccc-cccc-cccccccccccc', 'role', 'authenticated')::text, true);
select is((select count(*)::int from my_bookings), 2, 'le client Un voit ses 2 réservations');
select is((select count(*)::int from public.get_availability((select today from d), (select today + 15 from d)) where resource = 'jour' and used = 1), 2, 'disponibilités : 2 jours « jour » pris');
select is((select count(*)::int from information_schema.columns where table_name = 'my_bookings' and column_name in ('internal_note', 'mobile_money_ref', 'user_id', 'idempotency_key')), 0, 'my_bookings n''expose ni note interne, ni référence, ni identifiants');

-- Déclaration du transfert
select lives_ok(format($$select public.declare_transfer(%L)$$, (select id from made where name = 'priv1')), 'le propriétaire déclare son transfert');
select is((select status from my_bookings where id = (select id from made where name = 'priv1')), 'transfer_declared', 'statut : transfert déclaré');
select throws_ok(format($$select public.declare_transfer(%L)$$, (select id from made where name = 'priv1')), 'P0001', 'Ce ticket ne peut plus être déclaré.', 'on ne déclare pas deux fois');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'dddddddd-dddd-dddd-dddd-dddddddddddd', 'role', 'authenticated')::text, true);
select throws_ok(format($$select public.declare_transfer(%L)$$, (select id from made where name = 'priv1')), 'P0001', 'Réservation introuvable.', 'on ne déclare pas le ticket d''un autre');
select throws_ok(format($$select public.request_cancellation(%L)$$, (select id from made where name = 'priv1')), 'P0001', 'Réservation introuvable.', 'on n''annule pas le ticket d''un autre');
reset role;

-- Expiration : un ticket non déclaré libère ses dates, un ticket déclaré les garde
update bookings set hold_expires_at = now() - interval '1 minute' where user_id = 'dddddddd-dddd-dddd-dddd-dddddddddddd' and formula = 'reception';
select lives_ok($$select public.expire_holds()$$, 'expire_holds s''exécute');
select is((select status from bookings where user_id = 'dddddddd-dddd-dddd-dddd-dddddddddddd' and formula = 'reception'), 'expired', 'le ticket sans déclaration expire');
select is((select status from bookings where id = (select id from made where name = 'priv1')), 'transfer_declared', 'le ticket déclaré n''expire pas');

-- Annulation
update bookings set status = 'confirmed' where id = (select id from made where name = 'priv1');
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'cccccccc-cccc-cccc-cccc-cccccccccccc', 'role', 'authenticated')::text, true);
select is((public.cancellation_preview((select id from made where name = 'priv1')) ->> 'eligible')::boolean, true, 'à plus de 2 jours : remboursement prévu');
select is((public.request_cancellation((select id from made where name = 'priv1')) ->> 'refund_eligible')::boolean, true, 'demande d''annulation à temps');
select is((select status from my_bookings where id = (select id from made where name = 'priv1')), 'confirmed', 'la réservation reste confirmée jusqu''à la décision du propriétaire');
reset role;
update bookings set start_date = (select today + 1 from d) where id = (select id from made where name = 'priv1');
update bookings set cancel_requested_at = null, refund_eligible = null where id = (select id from made where name = 'priv1');
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'cccccccc-cccc-cccc-cccc-cccccccccccc', 'role', 'authenticated')::text, true);
select is((public.request_cancellation((select id from made where name = 'priv1')) ->> 'refund_eligible')::boolean, false, 'à moins de 2 jours : pas de remboursement');
reset role;

-- Revue finale : la vue my_bookings est en lecture seule pour un client
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'cccccccc-cccc-cccc-cccc-cccccccccccc', 'role', 'authenticated')::text, true);
select throws_ok($$update my_bookings set total = 1$$, '42501', null, 'un client ne modifie pas ses réservations par la vue');
select throws_ok($$delete from my_bookings$$, '42501', null, 'un client ne supprime pas ses réservations par la vue');
select throws_ok($$insert into my_bookings (id) values (gen_random_uuid())$$, '42501', null, 'un client n''insère pas dans la vue');
select throws_ok($$truncate public.blocked_dates$$, '42501', null, 'un client ne vide pas les dates bloquées');
reset role;

-- Revue finale : un ticket dont la retenue est écoulée apparaît expiré au client, même sans passage de expire_holds
select lives_ok($$insert into made select 'eff', (public.create_booking('30000000-0000-0000-0000-000000000003', 'k-eff',
  jsonb_build_object('formula', 'privatisation', 'start_date', (select today + 20 from d), 'end_date', (select today + 20 from d),
  'slots', jsonb_build_array('jour'), 'total', 200000, 'quote', '{}'::jsonb), '{}'::jsonb) ->> 'id')::uuid$$, 'ticket de test pour la retenue écoulée');
update bookings set hold_expires_at = now() - interval '1 minute' where id = (select id from made where name = 'eff');
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', '30000000-0000-0000-0000-000000000003', 'role', 'authenticated')::text, true);
select is((select status from my_bookings where id = (select id from made where name = 'eff')), 'expired', 'retenue écoulée : le client voit un ticket expiré');
reset role;

-- Revue finale : create_booking ne renvoie aucun champ interne, et un rejeu avec une autre demande est refusé
select is((select public.create_booking('40000000-0000-0000-0000-000000000004', 'k-rejeu',
  jsonb_build_object('formula', 'privatisation', 'start_date', (select today + 30 from d), 'end_date', (select today + 30 from d),
  'slots', jsonb_build_array('jour'), 'total', 200000, 'quote', '{}'::jsonb), '{}'::jsonb) ?| array['user_id', 'idempotency_key', 'internal_note', 'mobile_money_ref', 'updated_at']),
  false, 'la création ne renvoie aucun champ interne');
select is((select public.create_booking('40000000-0000-0000-0000-000000000004', 'k-rejeu',
  jsonb_build_object('formula', 'privatisation', 'start_date', (select today + 30 from d), 'end_date', (select today + 30 from d),
  'slots', jsonb_build_array('jour'), 'total', 200000, 'quote', '{}'::jsonb), '{}'::jsonb) ?| array['user_id', 'idempotency_key', 'internal_note', 'mobile_money_ref', 'updated_at']),
  false, 'le rejeu identique ne renvoie aucun champ interne non plus');
select is((select count(*)::int from bookings where user_id = '40000000-0000-0000-0000-000000000004' and idempotency_key = 'k-rejeu'), 1, 'le rejeu identique ne crée pas de second ticket');
select throws_ok($$select public.create_booking('40000000-0000-0000-0000-000000000004', 'k-rejeu',
  jsonb_build_object('formula', 'privatisation', 'start_date', (select today + 35 from d), 'end_date', (select today + 35 from d),
  'slots', jsonb_build_array('jour'), 'total', 200000, 'quote', '{}'::jsonb), '{}'::jsonb)$$, 'P0001',
  'Cette demande ne correspond plus au ticket déjà créé : modifiez-la puis réessayez.', 'un rejeu avec d''autres dates est refusé');

-- Journal en ajout seul
select throws_ok($$update booking_events set note = 'x'$$, 'P0001', 'Le journal est en ajout seul.', 'le journal refuse les modifications');
select throws_ok($$delete from booking_events$$, 'P0001', 'Le journal est en ajout seul.', 'le journal refuse les suppressions');

select * from finish();
rollback;
