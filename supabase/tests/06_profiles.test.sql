-- Profils clients : RLS, contraintes et suppression en cascade.
begin;

select plan(20);

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'admin@test.local'),
  ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'client@test.local'),
  ('dddddddd-dddd-dddd-dddd-dddddddddddd', 'autre@test.local');
insert into admins (user_id) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
insert into profiles (user_id, full_name, phone, created_at, updated_at)
  values ('dddddddd-dddd-dddd-dddd-dddddddddddd', 'Autre Client', '0321234567', '2020-01-01', '2020-01-01');

select has_table('public', 'profiles', 'la table profiles existe');
select is((select rowsecurity from pg_tables where schemaname = 'public' and tablename = 'profiles'), true, 'RLS activée sur profiles');

-- anon : aucun accès
set local role anon;
select throws_ok('select * from profiles', '42501', null, 'anon ne peut pas lire profiles');
select throws_ok($$insert into profiles (user_id, full_name, phone) values ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'Client', '0321234567')$$,
  '42501', null, 'anon ne peut pas écrire dans profiles');
reset role;

-- Client authentifié
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', 'cccccccc-cccc-cccc-cccc-cccccccccccc', 'role', 'authenticated')::text, true);

select lives_ok($$insert into profiles (user_id, full_name, phone) values ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'Client Test', '0321234567')$$,
  'un client crée son profil (téléphone à 10 chiffres)');
select is((select count(*)::int from profiles), 1, 'un client ne lit que son profil');
select is((select full_name from profiles), 'Client Test', 'le client lit son propre profil');
select throws_ok($$insert into profiles (user_id, full_name, phone) values ('dddddddd-dddd-dddd-dddd-dddddddddddd', 'Usurpé', '0321234567')$$,
  '42501', null, 'un client ne peut pas créer un profil au nom d''un autre');
select is((select count(*)::int from profiles where user_id = 'dddddddd-dddd-dddd-dddd-dddddddddddd'), 0, 'un client ne lit pas le profil d''un autre');

-- Contraintes
select throws_ok($$update profiles set phone = '034 21 410 31'$$, '23514', null, 'téléphone avec espaces refusé');
select throws_ok($$update profiles set phone = '0142141031'$$, '23514', null, 'téléphone ne commençant pas par 03 refusé');
select throws_ok($$update profiles set phone = 'abc'$$, '23514', null, 'téléphone non numérique refusé');
select throws_ok($$update profiles set full_name = ' a '$$, '23514', null, 'nom trop court après nettoyage refusé');
select lives_ok($$update profiles set full_name = 'Nouveau Nom'$$, 'un client modifie son profil');

-- updated_at change à la mise à jour (profil de fixture daté de 2020)
reset role;
update profiles set full_name = 'Autre Nom' where user_id = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
select ok((select updated_at > '2020-01-02' from profiles where user_id = 'dddddddd-dddd-dddd-dddd-dddddddddddd'),
  'updated_at est mis à jour automatiquement');

-- Administrateur : lit tout, ne modifie rien
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'role', 'authenticated')::text, true);
select is((select count(*)::int from profiles), 2, 'l''administrateur lit tous les profils');
update profiles set full_name = 'Modifié par admin';
select is((select count(*)::int from profiles where full_name = 'Modifié par admin'), 0, 'l''administrateur ne modifie aucun profil');
delete from profiles;
select is((select count(*)::int from profiles), 2, 'l''administrateur ne supprime aucun profil');
reset role;

-- Cascade
delete from auth.users where id = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
select is((select count(*)::int from profiles where user_id = 'cccccccc-cccc-cccc-cccc-cccccccccccc'), 0, 'supprimer l''utilisateur supprime son profil');
select is((select count(*)::int from profiles), 1, 'les autres profils restent');

select * from finish();
rollback;
