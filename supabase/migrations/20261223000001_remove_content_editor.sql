-- Le contenu du site vit désormais dans le code (src/data/content.seed.json) : plus de brouillon,
-- de publication ni d'historique en base. On supprime les tables et fonctions de l'ancien éditeur.
--
-- Conservés : la table `admins`, la fonction `is_admin()` et le bucket Storage `photos` (avec sa politique).
-- Le bucket est à vider à la main depuis le tableau de bord Supabase (Storage) s'il contient des fichiers.

drop view if exists public.published_content;

drop table if exists public.content_snapshots cascade;
drop table if exists public.texts cascade;
drop table if exists public.photo_slots cascade;
drop table if exists public.photos cascade;
drop table if exists public.pages_seo cascade;
drop table if exists public.faqs cascade;
drop table if exists public.list_items cascade;
drop table if exists public.rooms cascade;
drop table if exists public.prices cascade;
drop table if exists public.settings cascade;

-- Les fonctions après les tables : certains déclencheurs (supprimés avec leur table) en dépendent.
drop function if exists public.publish_content;
drop function if exists public.draft_content;
drop function if exists public.restore_snapshot;
drop function if exists public.reorder_list_items;
drop function if exists public.reorder_faqs;
drop function if exists public.photos_block_delete_if_in_room;
drop function if exists public.content_snapshots_append_only;
