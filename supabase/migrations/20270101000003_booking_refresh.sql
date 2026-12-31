-- Écran d'administration : libère les dates des tickets dont la retenue est écoulée avant d'afficher les listes.
create function public.refresh_bookings() returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.booking_assert_admin();
  perform public.expire_holds();
end;
$$;

revoke all on function public.refresh_bookings() from public, anon;
grant execute on function public.refresh_bookings() to authenticated;
