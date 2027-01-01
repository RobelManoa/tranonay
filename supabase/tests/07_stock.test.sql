-- Boissons : produits, journal de mouvements, comptes du jour.
begin;

select plan(89);

-- Une base qui contient déjà des données (essais, e2e) ne doit pas fausser les comptages : on repart de zéro dans cette transaction.
set local session_replication_role = replica;
delete from public.stock_movements;
delete from public.sales_day_items;
delete from public.sales_days;
delete from public.products;
set local session_replication_role = origin;

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'admin@test.local'),
  ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'client@test.local');
insert into admins (user_id) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');

insert into products (name, category, unit, sell_price, low_stock_threshold) values
  ('Bière test', 'Bières', 'bouteille', 5000, 6),
  ('Soda test', 'Sodas', 'canette', 2000, 6);
create temp table ids as select name, id from products;
grant select on ids to authenticated;

select has_table('public', 'products', 'la table products existe');
select has_table('public', 'stock_movements', 'la table stock_movements existe');
select has_table('public', 'sales_days', 'la table sales_days existe');
select has_table('public', 'sales_day_items', 'la table sales_day_items existe');
select has_view('public', 'product_stock', 'la vue product_stock existe');
select is((select count(*)::int from pg_tables where schemaname = 'public'
  and tablename in ('products', 'stock_movements', 'sales_days', 'sales_day_items') and rowsecurity), 4, 'RLS activée sur les quatre tables');

-- anon : aucun accès
set local role anon;
select throws_ok('select * from products', '42501', null, 'anon ne lit pas products');
select throws_ok('select * from product_stock', '42501', null, 'anon ne lit pas product_stock');
select throws_ok('select public.record_count(1, 0)', '42501', null, 'anon ne peut pas appeler record_count');
select throws_ok($$select public.save_sales_day(current_date, '[]'::jsonb)$$, '42501', null, 'anon ne peut pas appeler save_sales_day');
reset role;

-- Client authentifié (non administrateur)
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', 'cccccccc-cccc-cccc-cccc-cccccccccccc', 'role', 'authenticated')::text, true);
select is((select count(*)::int from products), 0, 'un client ne lit aucun produit');
select is((select count(*)::int from product_stock), 0, 'un client ne lit aucun stock');
select throws_ok($$insert into products (name, sell_price) values ('Pirate', 1)$$, '42501', null, 'un client ne crée pas de produit');
select throws_ok($$select public.receive_stock(1, 5, current_date)$$, 'P0001', 'Accès refusé.', 'un client ne reçoit pas de stock');
select throws_ok($$select public.save_sales_day(current_date, '[]'::jsonb)$$, 'P0001', 'Accès refusé.', 'un client ne saisit pas de journée');
reset role;

-- Administrateur
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'role', 'authenticated')::text, true);

select is((select count(*)::int from products), 2, 'l''administrateur lit les produits');
select is((select count(*)::int from product_stock where quantity = 0), 2, 'sans mouvement, le stock vaut 0');

select throws_ok($$insert into products (name, sell_price) values (' bière TEST ', 1000)$$, '23505', null, 'nom en double (casse et espaces ignorés) refusé');
select throws_ok($$insert into products (name, sell_price) values ('   ', 1000)$$, '23514', null, 'nom vide refusé');
select throws_ok($$insert into products (name, sell_price) values ('Gratuit', -1)$$, '23514', null, 'prix négatif refusé');
select throws_ok($$insert into products (name, sell_price, low_stock_threshold) values ('Seuil', 1, -1)$$, '23514', null, 'seuil négatif refusé');

-- Réception, perte, inventaire
select lives_ok($$select public.receive_stock((select id from ids where name = 'Bière test'), 24, (now() at time zone 'Indian/Antananarivo')::date - 1, 'Livraison')$$, 'réception de 24');
select is((select quantity from product_stock where product_id = (select id from ids where name = 'Bière test')), 24, 'stock = 24 après réception');
select lives_ok($$select public.record_loss((select id from ids where name = 'Bière test'), 2, (now() at time zone 'Indian/Antananarivo')::date - 1, 'Casse')$$, 'perte de 2');
select is((select quantity from product_stock where product_id = (select id from ids where name = 'Bière test')), 22, 'stock = 22 après perte');
select throws_ok($$select public.receive_stock((select id from ids where name = 'Bière test'), 0, current_date)$$, 'P0001', 'Quantité invalide.', 'réception de 0 refusée');
select throws_ok($$select public.receive_stock((select id from ids where name = 'Bière test'), -1, current_date)$$, 'P0001', 'Quantité invalide.', 'réception négative refusée');
select throws_ok($$select public.record_loss((select id from ids where name = 'Bière test'), 0, current_date)$$, 'P0001', 'Quantité invalide.', 'perte de 0 refusée');
select throws_ok($$select public.receive_stock((select id from ids where name = 'Bière test'), 1, (now() at time zone 'Indian/Antananarivo')::date + 1)$$, 'P0001', 'Cette date est dans le futur.', 'réception à une date future refusée');
select throws_ok($$select public.receive_stock(999999, 1, current_date)$$, 'P0001', 'Produit introuvable.', 'produit inconnu refusé');

select is((select public.record_count((select id from ids where name = 'Bière test'), 20)), -2, 'inventaire : écart de -2');
select is((select quantity from product_stock where product_id = (select id from ids where name = 'Bière test')), 20, 'stock = 20 après inventaire');
select is((select public.record_count((select id from ids where name = 'Bière test'), 20)), 0, 'inventaire identique : écart 0');
select is((select count(*)::int from stock_movements), 3, 'un inventaire sans écart n''écrit rien');
select throws_ok($$select public.record_count((select id from ids where name = 'Bière test'), -1)$$, 'P0001', 'Quantité invalide.', 'inventaire négatif refusé');

-- Comptes du jour
select lives_ok($$select public.save_sales_day((now() at time zone 'Indian/Antananarivo')::date - 1,
  jsonb_build_array(jsonb_build_object('product_id', (select id from ids where name = 'Bière test'), 'quantity', 5)))$$, 'première saisie de la journée d''hier');
select is((select quantity from product_stock where product_id = (select id from ids where name = 'Bière test')), 15, 'stock = 15 après 5 ventes');
select is((select unit_price from sales_day_items where product_id = (select id from ids where name = 'Bière test')), 5000, 'prix figé à la saisie');
select is((select count(*)::int from stock_movements where kind = 'sale'), 1, 'un mouvement de vente');
select lives_ok($$select public.save_sales_day((now() at time zone 'Indian/Antananarivo')::date - 1,
  jsonb_build_array(jsonb_build_object('product_id', (select id from ids where name = 'Bière test'), 'quantity', 5)))$$, 'même saisie une seconde fois');
select is((select count(*)::int from stock_movements where kind = 'sale'), 1, 'idempotent : aucun mouvement de plus');
select is((select quantity from product_stock where product_id = (select id from ids where name = 'Bière test')), 15, 'idempotent : stock inchangé');

update products set sell_price = 5500 where name = 'Bière test';
select lives_ok($$select public.save_sales_day((now() at time zone 'Indian/Antananarivo')::date - 1,
  jsonb_build_array(jsonb_build_object('product_id', (select id from ids where name = 'Bière test'), 'quantity', 5)))$$, 'resaisie après changement de prix');
select is((select unit_price from sales_day_items where product_id = (select id from ids where name = 'Bière test')), 5000, 'ligne inchangée : prix figé conservé');
select lives_ok($$select public.save_sales_day((now() at time zone 'Indian/Antananarivo')::date - 1,
  jsonb_build_array(jsonb_build_object('product_id', (select id from ids where name = 'Bière test'), 'quantity', 7)))$$, 'modification à 7');
select is((select sum(quantity)::int from stock_movements where kind = 'sale'), -7, 'seul l''écart de -2 est écrit');
select is((select count(*)::int from stock_movements where kind = 'sale'), 2, 'deux mouvements de vente');
select is((select unit_price from sales_day_items where product_id = (select id from ids where name = 'Bière test')), 5500, 'ligne modifiée : prix actuel');
select is((select quantity from product_stock where product_id = (select id from ids where name = 'Bière test')), 13, 'stock = 13');

-- Une ligne absente ou à 0 est retirée et le stock restitué
select lives_ok($$select public.receive_stock((select id from ids where name = 'Soda test'), 10, (now() at time zone 'Indian/Antananarivo')::date - 1)$$, 'réception de sodas');
select lives_ok($$select public.save_sales_day((now() at time zone 'Indian/Antananarivo')::date - 1,
  jsonb_build_array(jsonb_build_object('product_id', (select id from ids where name = 'Bière test'), 'quantity', 4),
                    jsonb_build_object('product_id', (select id from ids where name = 'Soda test'), 'quantity', 3)))$$, 'deux produits');
select is((select quantity from product_stock where product_id = (select id from ids where name = 'Soda test')), 7, 'stock soda = 7');
select lives_ok($$select public.save_sales_day((now() at time zone 'Indian/Antananarivo')::date - 1, '[]'::jsonb)$$, 'journée resaisie sans aucune ligne');
select is((select count(*)::int from sales_day_items), 0, 'les lignes sont retirées');
select is((select count(*)::int from sales_days where day = (now() at time zone 'Indian/Antananarivo')::date - 1), 1, 'la journée saisie à zéro existe');
select is((select quantity from product_stock where product_id = (select id from ids where name = 'Bière test')), 20, 'stock de bière restitué');
select is((select quantity from product_stock where product_id = (select id from ids where name = 'Soda test')), 10, 'stock de soda restitué');

-- Refus
select throws_ok($$select public.save_sales_day((now() at time zone 'Indian/Antananarivo')::date + 1, '[]'::jsonb)$$, 'P0001', 'Cette date est dans le futur.', 'journée future refusée');
select throws_ok($$select public.save_sales_day((now() at time zone 'Indian/Antananarivo')::date - 1,
  jsonb_build_array(jsonb_build_object('product_id', (select id from ids where name = 'Bière test'), 'quantity', -1)))$$, 'P0001', 'Quantité invalide.', 'quantité négative refusée');
select throws_ok($$select public.save_sales_day((now() at time zone 'Indian/Antananarivo')::date - 1,
  jsonb_build_array(jsonb_build_object('product_id', (select id from ids where name = 'Bière test'), 'quantity', 2.5)))$$, 'P0001', 'Quantité invalide.', 'quantité décimale refusée');
select throws_ok($$select public.save_sales_day((now() at time zone 'Indian/Antananarivo')::date - 1,
  jsonb_build_array(jsonb_build_object('product_id', (select id from ids where name = 'Bière test'), 'quantity', 1),
                    jsonb_build_object('product_id', (select id from ids where name = 'Bière test'), 'quantity', 2)))$$, 'P0001', 'Produit en double.', 'produit en double refusé');
select throws_ok($$select public.save_sales_day((now() at time zone 'Indian/Antananarivo')::date - 1,
  jsonb_build_array(jsonb_build_object('product_id', (select id from ids where name = 'Bière test'), 'quantity', 2),
                    jsonb_build_object('product_id', 999999, 'quantity', 1)))$$, 'P0001', 'Produit introuvable.', 'produit inconnu refusé');
select is((select quantity from product_stock where product_id = (select id from ids where name = 'Bière test')), 20, 'atomicité : stock inchangé après l''échec');
select is((select count(*)::int from sales_day_items), 0, 'atomicité : aucune ligne écrite');

-- Stock négatif accepté ; produit désactivé
select lives_ok($$select public.save_sales_day((now() at time zone 'Indian/Antananarivo')::date - 2,
  jsonb_build_array(jsonb_build_object('product_id', (select id from ids where name = 'Soda test'), 'quantity', 15)))$$, 'ventes supérieures au stock acceptées');
select is((select quantity from product_stock where product_id = (select id from ids where name = 'Soda test')), -5, 'le stock devient négatif');
update products set active = false where name = 'Soda test';
select throws_ok($$select public.save_sales_day((now() at time zone 'Indian/Antananarivo')::date - 3,
  jsonb_build_array(jsonb_build_object('product_id', (select id from ids where name = 'Soda test'), 'quantity', 1)))$$, 'P0001', 'Ce produit est désactivé.', 'nouvelle vente d''un produit désactivé refusée');
select lives_ok($$select public.save_sales_day((now() at time zone 'Indian/Antananarivo')::date - 2,
  jsonb_build_array(jsonb_build_object('product_id', (select id from ids where name = 'Soda test'), 'quantity', 15)))$$, 'journée passée d''un produit désactivé resaisissable');


-- Bornes, écritures directes et doublons déguisés
select throws_ok($$insert into products (name, sell_price) values ('Cher', 100000001)$$, '23514', null, 'prix de vente supérieur à 100 000 000 refusé');
select throws_ok($$select public.receive_stock((select id from ids where name = 'Bière test'), 1000001, current_date)$$, 'P0001', 'Quantité invalide.', 'réception au-delà de 1 000 000 refusée');
select throws_ok($$select public.save_sales_day((now() at time zone 'Indian/Antananarivo')::date - 5,
  jsonb_build_array(jsonb_build_object('product_id', (select id from ids where name = 'Bière test'), 'quantity', 1000001)))$$, 'P0001', 'Quantité invalide.', 'vente au-delà de 1 000 000 refusée');
select throws_ok($$select public.save_sales_day((now() at time zone 'Indian/Antananarivo')::date - 5,
  jsonb_build_array(jsonb_build_object('product_id', (select id from ids where name = 'Bière test')::text, 'quantity', 1),
                    jsonb_build_object('product_id', '0' || (select id from ids where name = 'Bière test')::text, 'quantity', 1)))$$, 'P0001', 'Produit en double.', 'identifiant écrit avec un zéro devant : doublon détecté');
select throws_ok($$insert into sales_days (day) values (current_date)$$, '42501', null, 'l''administrateur n''écrit pas directement dans sales_days');
select throws_ok($$delete from sales_day_items$$, '42501', null, 'l''administrateur ne supprime pas directement des lignes de ventes');

-- Journal en ajout seul, produits non supprimables
select throws_ok($$update stock_movements set note = 'x'$$, '42501', null, 'l''administrateur ne modifie pas le journal');
select throws_ok($$insert into stock_movements (product_id, kind, quantity, day) values (1, 'sale', 1, current_date)$$, '42501', null, 'l''administrateur n''écrit pas directement dans le journal');
select throws_ok($$delete from products where name = 'Bière test'$$, '23503', null, 'un produit avec historique ne se supprime pas');
-- Vue d'ensemble des stocks : stock et ventes des 30 jours qui finissent à p_today
insert into products (name, sell_price) values ('Fenêtre test', 1000), ('Sans vente test', 1000);
select lives_ok($$select public.save_sales_day(public.today_mg() - 30, jsonb_build_array(jsonb_build_object('product_id', (select id from products where name = 'Fenêtre test'), 'quantity', 7)))$$, 'vente à J-30');
select lives_ok($$select public.save_sales_day(public.today_mg() - 29, jsonb_build_array(jsonb_build_object('product_id', (select id from products where name = 'Fenêtre test'), 'quantity', 2)))$$, 'vente à J-29');
select lives_ok($$select public.save_sales_day(public.today_mg(), jsonb_build_array(jsonb_build_object('product_id', (select id from products where name = 'Fenêtre test'), 'quantity', 1)))$$, 'vente du jour');
select is((select sold30 from public.stock_overview(public.today_mg()) o join products p on p.id = o.product_id where p.name = 'Fenêtre test'), 3, 'J-29 et le jour comptés, J-30 non');
select is((select sold30 from public.stock_overview(public.today_mg() - 1) o join products p on p.id = o.product_id where p.name = 'Fenêtre test'), 9, 'ce qui suit p_today n''est pas compté');
select is((select stock from public.stock_overview(public.today_mg()) o join products p on p.id = o.product_id where p.name = 'Fenêtre test'), -10, 'stock déduit du journal');
select is((select array[stock, sold30] from public.stock_overview(public.today_mg()) o join products p on p.id = o.product_id where p.name = 'Sans vente test'), array[0, 0], 'produit sans mouvement : 0 et 0');
select set_config('request.jwt.claims', json_build_object('sub', 'cccccccc-cccc-cccc-cccc-cccccccccccc', 'role', 'authenticated')::text, true);
select throws_ok($$select * from public.stock_overview(current_date)$$, 'P0001', 'Accès refusé.', 'un client ne lit pas les stocks');
select is(has_function_privilege('anon', 'public.stock_overview(date)', 'execute'), false, 'aucune exécution sans connexion');
reset role;

select throws_ok($$update stock_movements set note = 'x'$$, 'P0001', 'Le journal est en ajout seul.', 'update refusé même au propriétaire');
select throws_ok($$delete from stock_movements$$, 'P0001', 'Le journal est en ajout seul.', 'delete refusé même au propriétaire');
select throws_ok($$truncate stock_movements$$, 'P0001', 'Le journal est en ajout seul.', 'truncate refusé même au propriétaire');

select * from finish();
rollback;
