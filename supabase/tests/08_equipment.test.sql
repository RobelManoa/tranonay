-- Matériel du lieu : emplacements, articles, journal de mouvements, fonctions d'administration.
begin;

select plan(72);

-- Une base qui contient déjà des données (essais, e2e) ne doit pas fausser les comptages : on repart de zéro dans cette transaction.
set local session_replication_role = replica;
delete from public.equipment_movements;
delete from public.equipment_items;
set local session_replication_role = origin;

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'admin@test.local'),
  ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'client@test.local');
insert into admins (user_id) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');

create temp table loc as select name, id from equipment_locations;
grant select on loc to authenticated;

select has_table('public', 'equipment_locations', 'la table equipment_locations existe');
select has_table('public', 'equipment_items', 'la table equipment_items existe');
select has_table('public', 'equipment_movements', 'la table equipment_movements existe');
select has_view('public', 'equipment_stock', 'la vue equipment_stock existe');
select is((select count(*)::int from pg_tables where schemaname = 'public'
  and tablename in ('equipment_locations', 'equipment_items', 'equipment_movements') and rowsecurity), 3, 'RLS activée sur les trois tables');
select is((select array_agg(name order by position) from equipment_locations),
  array['Rez-de-chaussée', '1er étage', '2e étage'], 'trois emplacements par défaut, dans l''ordre');

-- anon
set local role anon;
select throws_ok('select * from equipment_items', '42501', null, 'anon ne lit pas equipment_items');
select throws_ok('select * from equipment_stock', '42501', null, 'anon ne lit pas equipment_stock');
select throws_ok('select * from equipment_locations', '42501', null, 'anon ne lit pas les emplacements');
select throws_ok($$select public.add_equipment(1, 1, 1, current_date)$$, '42501', null, 'anon ne peut pas appeler add_equipment');
select throws_ok($$select public.create_equipment_item('x', 'y', null, '[]'::jsonb)$$, '42501', null, 'anon ne peut pas appeler create_equipment_item');
reset role;

-- Client non administrateur
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', 'cccccccc-cccc-cccc-cccc-cccccccccccc', 'role', 'authenticated')::text, true);
select is((select count(*)::int from equipment_locations), 0, 'un client ne lit aucun emplacement');
select is((select count(*)::int from equipment_stock), 0, 'un client ne lit aucun stock de matériel');
select throws_ok($$insert into equipment_items (name) values ('Pirate')$$, '42501', null, 'un client ne crée pas d''article');
select throws_ok($$select public.add_equipment(1, 1, 1, current_date)$$, 'P0001', 'Accès refusé.', 'un client ne peut pas ajouter de matériel');
reset role;

-- Administrateur
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'role', 'authenticated')::text, true);

select lives_ok($$select public.create_equipment_item('Chaise blanche', 'Mobilier', 15000, jsonb_build_array(
  jsonb_build_object('location_id', (select id from loc where name = 'Rez-de-chaussée'), 'quantity', 80),
  jsonb_build_object('location_id', (select id from loc where name = '1er étage'), 'quantity', 30),
  jsonb_build_object('location_id', (select id from loc where name = '2e étage'), 'quantity', 0)))$$, 'création d''un article avec stock initial');
select is((select quantity from equipment_stock where location_id = (select id from loc where name = 'Rez-de-chaussée')), 80, '80 au rez-de-chaussée');
select is((select quantity from equipment_stock where location_id = (select id from loc where name = '1er étage')), 30, '30 au 1er étage');
select is((select count(*)::int from equipment_stock), 2, 'un emplacement à 0 n''apparaît pas dans la vue');
select is((select count(*)::int from equipment_movements), 2, 'une quantité de 0 ne crée aucun mouvement');

select throws_ok($$select public.create_equipment_item(' CHAISE blanche ', 'Mobilier', null, '[]'::jsonb)$$, '23505', null, 'nom en double (casse et espaces ignorés) refusé');
select throws_ok($$select public.create_equipment_item('   ', 'Mobilier', null, '[]'::jsonb)$$, '23514', null, 'nom vide refusé');
select throws_ok($$select public.create_equipment_item('Table', 'Mobilier', -5, '[]'::jsonb)$$, '23514', null, 'valeur négative refusée');
select throws_ok($$select public.create_equipment_item('Table', 'Mobilier', null, jsonb_build_array(
  jsonb_build_object('location_id', (select id from loc where name = 'Rez-de-chaussée'), 'quantity', -1)))$$, 'P0001', 'Quantité invalide.', 'quantité de départ négative refusée');
select throws_ok($$select public.create_equipment_item('Table', 'Mobilier', null, jsonb_build_array(
  jsonb_build_object('location_id', (select id from loc where name = 'Rez-de-chaussée'), 'quantity', 2.5)))$$, 'P0001', 'Quantité invalide.', 'quantité de départ décimale refusée');
select throws_ok($$select public.create_equipment_item('Table', 'Mobilier', null, jsonb_build_array(
  jsonb_build_object('location_id', (select id from loc where name = 'Rez-de-chaussée'), 'quantity', 5),
  jsonb_build_object('location_id', 999999, 'quantity', 1)))$$, 'P0001', 'Emplacement introuvable.', 'emplacement inconnu refusé');
select is((select count(*)::int from equipment_items where name = 'Table'), 0, 'atomicité : l''article n''est pas créé après un échec');
select throws_ok($$select public.create_equipment_item('Table', 'Mobilier', null, jsonb_build_array(
  jsonb_build_object('location_id', (select id from loc where name = 'Rez-de-chaussée'), 'quantity', 5),
  jsonb_build_object('location_id', (select id from loc where name = 'Rez-de-chaussée'), 'quantity', 1)))$$, 'P0001', 'Emplacement en double.', 'emplacement en double refusé');

-- Ajout
select lives_ok($$select public.add_equipment((select id from equipment_items where name = 'Chaise blanche'),
  (select id from loc where name = '2e étage'), 10, (now() at time zone 'Indian/Antananarivo')::date, 'Achat')$$, 'ajout de 10 au 2e étage');
select is((select quantity from equipment_stock where location_id = (select id from loc where name = '2e étage')), 10, '10 au 2e étage');
select throws_ok($$select public.add_equipment((select id from equipment_items where name = 'Chaise blanche'),
  (select id from loc where name = '2e étage'), 0, current_date)$$, 'P0001', 'Quantité invalide.', 'ajout de 0 refusé');
select throws_ok($$select public.add_equipment((select id from equipment_items where name = 'Chaise blanche'),
  (select id from loc where name = '2e étage'), 1, (now() at time zone 'Indian/Antananarivo')::date + 1)$$, 'P0001', 'Cette date est dans le futur.', 'ajout à une date future refusé');
select throws_ok($$select public.add_equipment(999999, (select id from loc where name = '2e étage'), 1, current_date)$$, 'P0001', 'Article introuvable.', 'article inconnu refusé');

-- Casse et perte
select lives_ok($$select public.remove_equipment((select id from equipment_items where name = 'Chaise blanche'),
  (select id from loc where name = 'Rez-de-chaussée'), 6, 'breakage', (now() at time zone 'Indian/Antananarivo')::date, 'Mariage')$$, 'casse de 6');
select lives_ok($$select public.remove_equipment((select id from equipment_items where name = 'Chaise blanche'),
  (select id from loc where name = 'Rez-de-chaussée'), 4, 'loss', (now() at time zone 'Indian/Antananarivo')::date)$$, 'perte de 4');
select is((select quantity from equipment_stock where location_id = (select id from loc where name = 'Rez-de-chaussée')), 70, '70 au rez-de-chaussée');
select throws_ok($$select public.remove_equipment((select id from equipment_items where name = 'Chaise blanche'),
  (select id from loc where name = 'Rez-de-chaussée'), 1, 'autre', current_date)$$, 'P0001', 'Type de retrait invalide.', 'type de retrait inconnu refusé');
select throws_ok($$select public.remove_equipment((select id from equipment_items where name = 'Chaise blanche'),
  (select id from loc where name = 'Rez-de-chaussée'), 200, 'loss', current_date)$$, 'P0001', 'Il n''y a que 70 à cet endroit.', 'retrait supérieur au disponible refusé');
select is((select quantity from equipment_stock where location_id = (select id from loc where name = 'Rez-de-chaussée')), 70, 'rien n''est écrit après un retrait refusé');
select throws_ok($$select public.remove_equipment((select id from equipment_items where name = 'Chaise blanche'),
  (select id from loc where name = 'Rez-de-chaussée'), 0, 'loss', current_date)$$, 'P0001', 'Quantité invalide.', 'retrait de 0 refusé');

-- Déplacement
select lives_ok($$select public.move_equipment((select id from equipment_items where name = 'Chaise blanche'),
  (select id from loc where name = 'Rez-de-chaussée'), (select id from loc where name = '1er étage'), 20, (now() at time zone 'Indian/Antananarivo')::date, 'Mariage au 1er')$$, 'déplacement de 20');
select is((select quantity from equipment_stock where location_id = (select id from loc where name = 'Rez-de-chaussée')), 50, 'origine : 50');
select is((select quantity from equipment_stock where location_id = (select id from loc where name = '1er étage')), 50, 'arrivée : 50');
select is((select sum(quantity)::int from equipment_stock), 110, 'le total est conservé');
select is((select count(distinct transfer_id)::int from equipment_movements where kind = 'move'), 1, 'un seul identifiant de déplacement');
select is((select count(*)::int from equipment_movements where kind = 'move'), 2, 'deux lignes de déplacement');
select is((select sum(quantity)::int from equipment_movements where kind = 'move'), 0, 'les deux lignes s''annulent');
select throws_ok($$select public.move_equipment((select id from equipment_items where name = 'Chaise blanche'),
  (select id from loc where name = 'Rez-de-chaussée'), (select id from loc where name = '1er étage'), 500, current_date)$$, 'P0001', 'Il n''y a que 50 à cet endroit.', 'déplacement supérieur au disponible refusé');
select throws_ok($$select public.move_equipment((select id from equipment_items where name = 'Chaise blanche'),
  (select id from loc where name = '1er étage'), (select id from loc where name = '1er étage'), 1, current_date)$$, 'P0001', 'Choisissez deux emplacements différents.', 'origine = arrivée refusé');
select throws_ok($$select public.move_equipment((select id from equipment_items where name = 'Chaise blanche'),
  (select id from loc where name = 'Rez-de-chaussée'), 999999, 5, current_date)$$, 'P0001', 'Emplacement introuvable.', 'arrivée inconnue refusée');
select is((select quantity from equipment_stock where location_id = (select id from loc where name = 'Rez-de-chaussée')), 50, 'atomicité : origine inchangée après un échec');
select is((select count(*)::int from equipment_movements where kind = 'move'), 2, 'atomicité : aucune ligne de déplacement ajoutée');

-- Inventaire
select is((select public.count_equipment((select id from equipment_items where name = 'Chaise blanche'),
  (select id from loc where name = 'Rez-de-chaussée'), 48, (now() at time zone 'Indian/Antananarivo')::date)), -2, 'inventaire : écart de -2');
select is((select quantity from equipment_stock where location_id = (select id from loc where name = 'Rez-de-chaussée')), 48, 'stock = 48 après inventaire');
select is((select public.count_equipment((select id from equipment_items where name = 'Chaise blanche'),
  (select id from loc where name = 'Rez-de-chaussée'), 48, (now() at time zone 'Indian/Antananarivo')::date)), 0, 'inventaire identique : écart 0');
select is((select count(*)::int from equipment_movements where kind = 'count'), 1, 'un inventaire sans écart n''écrit rien');
select is((select public.count_equipment((select id from equipment_items where name = 'Chaise blanche'),
  (select id from loc where name = '2e étage'), 0, (now() at time zone 'Indian/Antananarivo')::date)), -10, 'inventaire à 0 accepté');
select is((select count(*)::int from equipment_stock where location_id = (select id from loc where name = '2e étage')), 0, 'la ligne à zéro disparaît de la vue');
select throws_ok($$select public.count_equipment((select id from equipment_items where name = 'Chaise blanche'),
  (select id from loc where name = '2e étage'), -1, current_date)$$, 'P0001', 'Quantité invalide.', 'inventaire négatif refusé');

-- Emplacement et article désactivés
update equipment_locations set active = false where name = '2e étage';
select throws_ok($$select public.add_equipment((select id from equipment_items where name = 'Chaise blanche'),
  (select id from loc where name = '2e étage'), 1, current_date)$$, 'P0001', 'Cet emplacement n''est plus utilisé.', 'ajout dans un emplacement désactivé refusé');
select throws_ok($$select public.move_equipment((select id from equipment_items where name = 'Chaise blanche'),
  (select id from loc where name = 'Rez-de-chaussée'), (select id from loc where name = '2e étage'), 1, current_date)$$, 'P0001', 'Cet emplacement n''est plus utilisé.', 'déplacement vers un emplacement désactivé refusé');
select ok((select count(*) > 0 from equipment_movements where location_id = (select id from loc where name = '2e étage')), 'l''historique de l''emplacement désactivé est conservé');
update equipment_items set active = false where name = 'Chaise blanche';
select throws_ok($$select public.add_equipment((select id from equipment_items where name = 'Chaise blanche'),
  (select id from loc where name = 'Rez-de-chaussée'), 1, current_date)$$, 'P0001', 'Cet article est désactivé.', 'ajout sur un article désactivé refusé');


-- Bornes
select throws_ok($$select public.add_equipment((select id from equipment_items where name = 'Chaise blanche'),
  (select id from loc where name = 'Rez-de-chaussée'), 1000001, current_date)$$, 'P0001', 'Quantité invalide.', 'ajout au-delà de 1 000 000 refusé');
select throws_ok($$select public.create_equipment_item('Énorme', 'Mobilier', null, jsonb_build_array(
  jsonb_build_object('location_id', (select id from loc where name = 'Rez-de-chaussée'), 'quantity', 1000001)))$$, 'P0001', 'Quantité invalide.', 'quantité de départ au-delà de 1 000 000 refusée');
select throws_ok($$select public.create_equipment_item('Précieux', 'Mobilier', 100000001, '[]'::jsonb)$$, '23514', null, 'valeur de remplacement au-delà de 100 000 000 refusée');

-- Journal en ajout seul
select throws_ok($$update equipment_movements set note = 'x'$$, '42501', null, 'l''administrateur ne modifie pas le journal');
select throws_ok($$insert into equipment_movements (item_id, location_id, kind, quantity, day) values (1, 1, 'add', 1, current_date)$$, '42501', null, 'l''administrateur n''écrit pas directement dans le journal');
select throws_ok($$delete from equipment_items where name = 'Chaise blanche'$$, '23503', null, 'un article avec historique ne se supprime pas');
reset role;

select throws_ok($$update equipment_movements set note = 'x'$$, 'P0001', 'Le journal est en ajout seul.', 'update refusé même au propriétaire');
select throws_ok($$delete from equipment_movements$$, 'P0001', 'Le journal est en ajout seul.', 'delete refusé même au propriétaire');
select throws_ok($$truncate equipment_movements$$, 'P0001', 'Le journal est en ajout seul.', 'truncate refusé même au propriétaire');

select * from finish();
rollback;
