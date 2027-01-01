-- Écran Stocks : stock et ventes des 30 jours (p_today compris) de chaque produit, en une lecture.
-- Évite de télécharger toutes les lignes de ventes, tronquées à 1 000 par PostgREST.

create function public.stock_overview(p_today date)
returns table (product_id bigint, stock integer, sold30 integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform public.stock_assert_admin();
  return query
    select p.id,
           coalesce((select sum(m.quantity) from public.stock_movements m where m.product_id = p.id), 0)::integer,
           coalesce((select sum(i.quantity) from public.sales_day_items i
                     where i.product_id = p.id and i.day between p_today - 29 and p_today), 0)::integer
    from public.products p;
end;
$$;

-- Le calcul des ventes lit les lignes par produit puis par jour.
create index sales_day_items_product_idx on public.sales_day_items (product_id, day);

revoke all on function public.stock_overview(date) from public, anon;
grant execute on function public.stock_overview(date) to authenticated;
