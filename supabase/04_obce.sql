-- Aktualizace: úprava a mazání obcí. Spusťte jednou po 03_sprava.sql.
begin;
create function public.uprav_obec(p_obec uuid, p_nazev text, p_lat double precision default null, p_lng double precision default null, p_zoom int default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.jsem_spravce() then raise exception 'Nemáte oprávnění'; end if;
  if length(trim(coalesce(p_nazev, ''))) not between 1 and 60 then raise exception 'Zadejte název obce'; end if;
  if p_lat is not null and (p_lng is null or p_lat not between 48 and 51.2 or p_lng not between 12 and 19) then raise exception 'Místo musí být v České republice'; end if;
  update public.obce set nazev = trim(p_nazev), lat = coalesce(p_lat, lat), lng = coalesce(p_lng, lng), zoom = least(18, greatest(10, coalesce(p_zoom, zoom))) where id = p_obec;
  if not found then raise exception 'Obec už neexistuje'; end if;
end $$;

create function public.souhrn_obce(p_obec uuid) returns table (voda bigint, objekty bigint, plany bigint, lide bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.jsem_spravce() then raise exception 'Nemáte oprávnění'; end if;
  return query select (select count(*) from public.voda v where v.obec_id = p_obec), (select count(*) from public.objekty o where o.obec_id = p_obec),
    (select count(*) from public.plany p where p.obec_id = p_obec), (select count(*) from public.clenove c where c.obec_id = p_obec) + (select count(*) from public.pozvanky z where z.obec_id = p_obec);
end $$;

-- opsaný název kontroluje i databáze, nejen aplikace
create function public.smaz_obec(p_obec uuid, p_potvrzeni text) returns void
language plpgsql security definer set search_path = '' as $$
declare n text;
begin
  if not public.jsem_spravce() then raise exception 'Nemáte oprávnění'; end if;
  select nazev into n from public.obce where id = p_obec for update;
  if n is null then raise exception 'Obec už neexistuje'; end if;
  if trim(coalesce(p_potvrzeni, '')) <> n then raise exception 'Opsaný název nesouhlasí'; end if;
  if (select count(*) from public.obce) = 1 then raise exception 'Poslední obec smazat nejde'; end if;
  delete from public.obce where id = p_obec;
end $$;

-- Správce smí uklidit jen soubory po obcích, které už neexistují. Plány ostatních obcí tím nezíská.
create function public.osirely_soubor(p_cesta text) returns boolean language sql stable security definer set search_path = '' as $$
  select public.jsem_spravce() and public.obec_souboru(p_cesta) is not null
    and not exists (select 1 from public.obce o where o.id = public.obec_souboru(p_cesta)) $$;
create function public.osirele_soubory() returns table (slozka text, cesta text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.jsem_spravce() then raise exception 'Nemáte oprávnění'; end if;
  return query select s.bucket_id::text, s.name::text from storage.objects s where s.bucket_id in ('fotky', 'plany') and public.osirely_soubor(s.name) limit 1000;
end $$;
create policy uklid_cteni on storage.objects for select to authenticated using (bucket_id in ('fotky', 'plany') and public.osirely_soubor(name));
create policy uklid_smazani on storage.objects for delete to authenticated using (bucket_id in ('fotky', 'plany') and public.osirely_soubor(name));

revoke execute on function public.uprav_obec(uuid, text, double precision, double precision, int), public.souhrn_obce(uuid), public.smaz_obec(uuid, text),
  public.osirely_soubor(text), public.osirele_soubory() from public, anon;
grant execute on function public.uprav_obec(uuid, text, double precision, double precision, int), public.souhrn_obce(uuid), public.smaz_obec(uuid, text),
  public.osirely_soubor(text), public.osirele_soubory() to authenticated;
commit;
notify pgrst, 'reload schema';
select 'Hotovo, obce jde upravovat a mazat v aplikaci' as vysledek;
