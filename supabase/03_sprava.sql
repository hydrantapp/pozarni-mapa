-- Aktualizace: starosta, jména lidí, správce aplikace a zakládání obcí. Spusťte jednou po 01 a 02.
begin;
alter table public.clenove add column jmeno text not null default '' check (length(jmeno) <= 80);
alter table public.pozvanky add column jmeno text not null default '' check (length(jmeno) <= 80);
alter table public.clenove drop constraint clenove_role_check, add constraint clenove_role_check check (role in ('velitel','schvalovatel','hasic','starosta','urednik'));
alter table public.pozvanky drop constraint pozvanky_role_check, add constraint pozvanky_role_check check (role in ('velitel','schvalovatel','hasic','starosta','urednik'));
alter table public.obce add column zapad double precision, add column jih double precision, add column vychod double precision, add column sever double precision;
update public.obce set zapad = 18.03, jih = 49.43, vychod = 18.16, sever = 49.53 where slug = 'zubri';

create table public.spravci (user_id uuid primary key references auth.users on delete cascade);
alter table public.spravci enable row level security;
revoke all on public.spravci from anon, authenticated;
-- správcem aplikace se stane první velitel
insert into public.spravci select c.user_id from public.clenove c join auth.users u on u.id = c.user_id where c.role = 'velitel' order by u.created_at limit 1;

create function public.jsem_spravce() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.spravci s where s.user_id = auth.uid()) $$;

-- starosta má v datech stejná práva jako úředník
create or replace function public.ma_roli(p_obec uuid, p_role text[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.clenove c where c.obec_id = p_obec and c.user_id = auth.uid()
    and (case c.role when 'starosta' then 'urednik' else c.role end) = any (p_role)) $$;

create or replace function public.moje_clenstvi() returns table (obec_id uuid, role text)
language plpgsql security definer set search_path = '' as $$
declare m text;
begin
  select lower(u.email) into m from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null;
  if m is not null then
    insert into public.clenove (obec_id, user_id, role, jmeno)
      select p.obec_id, auth.uid(), p.role, p.jmeno from public.pozvanky p where p.email = m
      on conflict on constraint clenove_pkey do update set role = excluded.role, jmeno = excluded.jmeno;
    delete from public.pozvanky p where p.email = m;
  end if;
  return query select c.obec_id, c.role from public.clenove c where c.user_id = auth.uid();
end $$;

drop function public.seznam_clenu(uuid);
create function public.seznam_clenu(p_obec uuid) returns table (email text, role text, jmeno text, ceka boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.ma_roli(p_obec, '{velitel}') or public.jsem_spravce()) then raise exception 'Nemáte oprávnění'; end if;
  return query select u.email::text, c.role, c.jmeno, false from public.clenove c join auth.users u on u.id = c.user_id where c.obec_id = p_obec
    union all select p.email, p.role, p.jmeno, true from public.pozvanky p where p.obec_id = p_obec order by 3, 1;
end $$;

drop function public.nastav_clena(uuid, text, text);
create function public.nastav_clena(p_obec uuid, p_email text, p_role text, p_jmeno text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare m text := lower(trim(p_email)); u uuid; j text := coalesce(trim(p_jmeno), '');
begin
  if not (public.ma_roli(p_obec, '{velitel}') or public.jsem_spravce()) then raise exception 'Nemáte oprávnění'; end if;
  if m !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Neplatný e-mail'; end if;
  select id into u from auth.users where lower(email) = m and email_confirmed_at is not null;
  if u = auth.uid() and not public.jsem_spravce() and not exists (select 1 from public.clenove c where c.obec_id = p_obec and c.user_id = u and c.role = p_role) then
    raise exception 'Vlastní roli změnit nemůžete'; end if;
  delete from public.pozvanky where obec_id = p_obec and email = m;
  if p_role is null then delete from public.clenove where obec_id = p_obec and user_id = u;
  elsif u is null then insert into public.pozvanky (obec_id, email, role, jmeno) values (p_obec, m, p_role, j);
  else insert into public.clenove (obec_id, user_id, role, jmeno) values (p_obec, u, p_role, j)
    on conflict (obec_id, user_id) do update set role = excluded.role, jmeno = excluded.jmeno;
  end if;
end $$;

create function public.zaloz_obec(p_slug text, p_nazev text, p_lat double precision, p_lng double precision,
  p_zapad double precision, p_jih double precision, p_vychod double precision, p_sever double precision, p_velitel text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare o uuid;
begin
  if not public.jsem_spravce() then raise exception 'Nemáte oprávnění'; end if;
  if p_lat not between 48 and 51.2 or p_lng not between 12 and 19 then raise exception 'Obec musí být v České republice'; end if;
  if exists (select 1 from public.obce where slug = p_slug) then raise exception 'Obec s touto adresou už existuje'; end if;
  insert into public.obce (slug, nazev, lat, lng, zoom, zapad, jih, vychod, sever)
    values (p_slug, trim(p_nazev), p_lat, p_lng, 15, p_zapad, p_jih, p_vychod, p_sever) returning id into o;
  if coalesce(trim(p_velitel), '') = '' then insert into public.clenove (obec_id, user_id, role) values (o, auth.uid(), 'velitel');
  else perform public.nastav_clena(o, p_velitel, 'velitel', ''); end if;
end $$;

revoke execute on function public.jsem_spravce(), public.seznam_clenu(uuid), public.nastav_clena(uuid, text, text, text),
  public.zaloz_obec(text, text, double precision, double precision, double precision, double precision, double precision, double precision, text) from public, anon;
grant execute on function public.jsem_spravce(), public.seznam_clenu(uuid), public.nastav_clena(uuid, text, text, text),
  public.zaloz_obec(text, text, double precision, double precision, double precision, double precision, double precision, double precision, text) to authenticated;
commit;
notify pgrst, 'reload schema';
select u.email as spravce_aplikace from public.spravci s join auth.users u on u.id = s.user_id;
