-- Profil d'un client : nom et téléphone, saisis à la première réservation (phase 2).
-- Chaque client ne voit et ne modifie que son propre profil ; l'administrateur peut tout lire (jamais modifier).

create table public.profiles (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  full_name  text not null check (char_length(btrim(full_name)) between 2 and 100),
  phone      text not null check (phone ~ '^03[2-9][0-9]{7}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create function public.profiles_touch_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function public.profiles_touch_updated_at();

alter table public.profiles enable row level security;

create policy profiles_own_select on public.profiles
  for select to authenticated using (user_id = auth.uid());
create policy profiles_own_insert on public.profiles
  for insert to authenticated with check (user_id = auth.uid());
create policy profiles_own_update on public.profiles
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy profiles_admin_select on public.profiles
  for select to authenticated using (public.is_admin());

revoke all on public.profiles from anon;
