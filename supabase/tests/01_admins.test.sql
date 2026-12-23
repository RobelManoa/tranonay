-- Administrateurs : is_admin(), table admins, et absence de l'ancien schéma de contenu.
-- Les rôles sont simulés avec `set local role` + `request.jwt.claims` pour que auth.uid() fonctionne.
begin;

select plan(21);

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'admin@test.local'),
  ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'client@test.local');
insert into admins (user_id) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');

-- Structure
select has_function('public', 'is_admin', 'is_admin() existe');
select is(
  (select prosecdef from pg_proc where proname = 'is_admin' and pronamespace = 'public'::regnamespace),
  true, 'is_admin() est security definer'
);
select is(
  (select rowsecurity from pg_tables where schemaname = 'public' and tablename = 'admins'),
  true, 'la RLS est activée sur admins'
);

-- Ancien schéma de contenu supprimé
select hasnt_table('public', 'prices', 'la table prices a disparu');
select hasnt_table('public', 'rooms', 'la table rooms a disparu');
select hasnt_table('public', 'settings', 'la table settings a disparu');
select hasnt_table('public', 'content_snapshots', 'la table content_snapshots a disparu');
select hasnt_table('public', 'texts', 'la table texts a disparu');
select hasnt_view('public', 'published_content', 'la vue published_content a disparu');
select hasnt_function('public', 'publish_content', 'publish_content() a disparu');
select hasnt_function('public', 'draft_content', 'draft_content() a disparu');
select hasnt_function('public', 'restore_snapshot', 'restore_snapshot() a disparu');

-- anon
set local role anon;
select throws_ok('select * from admins', '42501', null, 'anon ne peut pas lire admins');
reset role;

-- Administrateur
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'role', 'authenticated')::text, true);
select is(is_admin(), true, 'un administrateur est reconnu');
select is((select count(*)::int from admins), 1, 'un administrateur lit la liste des administrateurs');
reset role;

-- Client authentifié non administrateur
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', 'cccccccc-cccc-cccc-cccc-cccccccccccc', 'role', 'authenticated')::text, true);
select is(is_admin(), false, 'un client authentifié n''est pas administrateur');
select is((select count(*)::int from admins), 0, 'un client ne lit aucune ligne de admins');
select throws_ok($$insert into admins (user_id) values ('cccccccc-cccc-cccc-cccc-cccccccccccc')$$,
  '42501', null, 'un client ne peut pas s''ajouter comme administrateur');
reset role;

-- Le bucket Storage `photos` est conservé (à vider à la main depuis le tableau de bord Supabase)
select is((select count(*)::int from storage.buckets where id = 'photos'), 1, 'le bucket photos est conservé');
select is((select count(*)::int from pg_policies where schemaname = 'public' and 'anon' = any(roles)), 0, 'aucune politique pour anon');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'admins'), 1, 'admins a une seule politique');

select * from finish();
rollback;
