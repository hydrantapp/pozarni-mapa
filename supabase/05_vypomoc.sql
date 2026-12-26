-- Aktualizace: dočasné zpřístupnění objektů sousední jednotce. Spusťte jednou po 04_obce.sql.
begin;
create table public.sdileni (
  id uuid primary key default gen_random_uuid(),
  obec_id uuid not null references public.obce on delete cascade,
  komu_obec uuid not null references public.obce on delete cascade,
  objekt_id uuid, -- prázdné = všechny objekty obce
  do_kdy timestamptz not null, vytvoril uuid references auth.users on delete set null,
  vytvoreno timestamptz not null default now(),
  check (obec_id <> komu_obec),
  foreign key (objekt_id, obec_id) references public.objekty (id, obec_id) on delete cascade
);
create index on public.sdileni (obec_id, do_kdy);
create index on public.sdileni (komu_obec, do_kdy);
alter table public.sdileni enable row level security;
revoke all on public.sdileni from anon, authenticated;
grant select (id, obec_id, komu_obec, objekt_id, do_kdy, vytvoreno) on public.sdileni to authenticated;
create policy cteni on public.sdileni for select to authenticated using (
  public.ma_roli(obec_id, '{velitel}') or public.ma_roli(komu_obec, '{velitel,schvalovatel,hasic}'));

create function public.sdilej(p_obec uuid, p_komu uuid, p_objekt uuid, p_hodin int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.ma_roli(p_obec, '{velitel}') then raise exception 'Nemáte oprávnění'; end if;
  if p_hodin is null or p_hodin not between 1 and 168 then raise exception 'Nejdéle na 7 dní'; end if;
  insert into public.sdileni (obec_id, komu_obec, objekt_id, do_kdy, vytvoril) values (p_obec, p_komu, p_objekt, now() + make_interval(hours => p_hodin), auth.uid());
end $$;
-- ukončené sdílení se nemaže, zůstává jako záznam
create function public.ukonci_sdileni(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.sdileni set do_kdy = now() where id = p_id and do_kdy > now() and public.ma_roli(obec_id, '{velitel}');
  if not found then raise exception 'Sdílení už neplatí nebo nemáte oprávnění'; end if;
end $$;

create function public.sdileno_mi(p_obec uuid, p_objekt uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.sdileni s where s.obec_id = p_obec and (s.objekt_id is null or s.objekt_id = p_objekt)
    and s.do_kdy > now() and public.ma_roli(s.komu_obec, '{velitel,schvalovatel,hasic}')) $$;
create function public.objekt_souboru(p_cesta text) returns uuid language sql immutable set search_path = '' as $$
  select case when split_part(p_cesta, '/', 2) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then split_part(p_cesta, '/', 2)::uuid end $$;

create policy vypomoc on public.objekty for select to authenticated using (public.sdileno_mi(obec_id, id));
create policy vypomoc on public.objekty_citlive for select to authenticated using (public.sdileno_mi(obec_id, objekt_id));
create policy vypomoc on public.plany for select to authenticated using (public.sdileno_mi(obec_id, objekt_id));
create policy vypomoc_plany on storage.objects for select to authenticated using (bucket_id = 'plany' and public.sdileno_mi(public.obec_souboru(name), public.objekt_souboru(name)));

revoke execute on function public.sdilej(uuid, uuid, uuid, int), public.ukonci_sdileni(uuid), public.sdileno_mi(uuid, uuid), public.objekt_souboru(text) from public, anon;
grant execute on function public.sdilej(uuid, uuid, uuid, int), public.ukonci_sdileni(uuid), public.sdileno_mi(uuid, uuid), public.objekt_souboru(text) to authenticated;
create index voda_poloha on public.voda (lat, lng);
commit;
notify pgrst, 'reload schema';
select 'Hotovo, výpomoc sousedů je připravená' as vysledek;
