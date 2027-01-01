-- Durcissement avant la mise en ligne.
-- 1. Supabase accorde par défaut TRUNCATE, TRIGGER et REFERENCES aux comptes connectés : aucun écran n'en a besoin.
--    Lecture et écriture restent filtrées par la RLS.
revoke truncate, trigger, references on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke truncate, trigger, references on tables from anon, authenticated;

-- 2. Le bucket `photos` datait de l'ancien éditeur de contenu : le site n'y lit plus rien. On le ferme
--    (il reste lisible par l'administrateur via les politiques de stockage, s'il en existe).
update storage.buckets set public = false where id = 'photos';
