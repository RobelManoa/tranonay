-- Durcissement avant la mise en ligne : droits inutiles retirés, bucket de l'ancien éditeur de contenu fermé.
begin;

select plan(5);

select is(
  (select count(*)::int from information_schema.role_table_grants
   where table_schema = 'public' and grantee in ('anon', 'authenticated') and privilege_type in ('TRUNCATE', 'TRIGGER', 'REFERENCES')),
  0, 'aucun droit TRUNCATE, TRIGGER ou REFERENCES pour les comptes connectés ou anonymes');
select is((select public from storage.buckets where id = 'photos'), false, 'le bucket photos (ancien éditeur de contenu) n''est plus public');
select ok(has_table_privilege('authenticated', 'public.products', 'SELECT'), 'un compte connecté garde la lecture (filtrée par la RLS)');
select ok(has_table_privilege('authenticated', 'public.products', 'INSERT'), 'un compte connecté garde l''écriture (filtrée par la RLS)');
select ok(has_table_privilege('authenticated', 'public.my_bookings', 'SELECT') and not has_table_privilege('authenticated', 'public.my_bookings', 'UPDATE'), 'my_bookings reste en lecture seule');

select * from finish();
rollback;
