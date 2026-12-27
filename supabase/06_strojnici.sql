-- Aktualizace: kalendář pohotovosti strojníků. Spusťte jednou po 05_vypomoc.sql.
begin;
alter table public.clenove add column strojnik boolean not null default false, add constraint strojnik_jen_v_jednotce check (not strojnik or role in ('velitel','schvalovatel','hasic'));
alter table public.pozvanky add column strojnik boolean not null default false;

create table public.pohotovost (
  obec_id uuid not null, user_id uuid not null, den date not null,
  stav text not null check (stav in ('ano','ne','cast')), od time, "do" time,
  primary key (obec_id, user_id, den), check ((stav = 'cast') = (od is not null and "do" is not null)), check (od is distinct from "do" or od is null),
  foreign key (obec_id, user_id) references public.clenove on delete cascade
);
create table public.pohotovost_tyden (
  obec_id uuid not null, user_id uuid not null, den int not null check (den between 1 and 7), -- 1 = pondělí
  stav text not null check (stav in ('ano','ne','cast')), od time, "do" time,
  primary key (obec_id, user_id, den), check ((stav = 'cast') = (od is not null and "do" is not null)), check (od is distinct from "do" or od is null),
  foreign key (obec_id, user_id) references public.clenove on delete cascade
);
create table public.jednotky (obec_id uuid primary key references public.obce on delete cascade, min_strojniku int not null default 2 check (min_strojniku between 1 and 5));
alter table public.pohotovost enable row level security;
alter table public.pohotovost_tyden enable row level security;
alter table public.jednotky enable row level security;
revoke all on public.pohotovost, public.pohotovost_tyden, public.jednotky from anon, authenticated;
grant select, insert, update, delete on public.pohotovost, public.pohotovost_tyden to authenticated;
grant select, insert, update on public.jednotky to authenticated;

-- zapisuje strojník za sebe, nebo velitel za kohokoli z vlastních strojníků
create function public.smi_pohotovost(p_obec uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (public.ma_roli(p_obec, '{velitel}') or (p_user = auth.uid() and public.ma_roli(p_obec, '{schvalovatel,hasic}')))
    and exists (select 1 from public.clenove c where c.obec_id = p_obec and c.user_id = p_user and c.strojnik) $$;
create policy cteni on public.pohotovost for select to authenticated using (public.ma_roli(obec_id, '{velitel,schvalovatel,hasic}'));
create policy zapis on public.pohotovost for all to authenticated using (public.smi_pohotovost(obec_id, user_id)) with check (public.smi_pohotovost(obec_id, user_id));
create policy cteni on public.pohotovost_tyden for select to authenticated using (public.ma_roli(obec_id, '{velitel,schvalovatel,hasic}'));
create policy zapis on public.pohotovost_tyden for all to authenticated using (public.smi_pohotovost(obec_id, user_id)) with check (public.smi_pohotovost(obec_id, user_id));
create policy cteni on public.jednotky for select to authenticated using (public.ma_roli(obec_id, '{velitel,schvalovatel,hasic}'));
create policy zapis on public.jednotky for all to authenticated using (public.ma_roli(obec_id, '{velitel}')) with check (public.ma_roli(obec_id, '{velitel}'));

-- staré záznamy se samy mažou, nikdo nepotřebuje historii nepřítomnosti
create function public.pohotovost_uklid() returns trigger language plpgsql security definer set search_path = '' as $$
begin delete from public.pohotovost where den < current_date - 60; return null; end $$;
create trigger uklid after insert on public.pohotovost for each statement execute function public.pohotovost_uklid();

create function public.strojnici(p_obec uuid) returns table (user_id uuid, jmeno text, ja boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.ma_roli(p_obec, '{velitel,schvalovatel,hasic}') then raise exception 'Nemáte oprávnění'; end if;
  return query select c.user_id, coalesce(nullif(c.jmeno, ''), split_part(u.email::text, '@', 1)), c.user_id = auth.uid()
    from public.clenove c join auth.users u on u.id = c.user_id where c.obec_id = p_obec and c.strojnik order by 2;
end $$;

create or replace function public.moje_clenstvi() returns table (obec_id uuid, role text)
language plpgsql security definer set search_path = '' as $$
declare m text;
begin
  select lower(u.email) into m from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null;
  if m is not null then
    insert into public.clenove (obec_id, user_id, role, jmeno, strojnik)
      select p.obec_id, auth.uid(), p.role, p.jmeno, p.strojnik from public.pozvanky p where p.email = m
      on conflict on constraint clenove_pkey do update set role = excluded.role, jmeno = excluded.jmeno, strojnik = excluded.strojnik;
    delete from public.pozvanky p where p.email = m;
  end if;
  return query select c.obec_id, c.role from public.clenove c where c.user_id = auth.uid();
end $$;

drop function public.seznam_clenu(uuid);
create function public.seznam_clenu(p_obec uuid) returns table (email text, role text, jmeno text, ceka boolean, strojnik boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.ma_roli(p_obec, '{velitel}') or public.jsem_spravce()) then raise exception 'Nemáte oprávnění'; end if;
  return query select u.email::text, c.role, c.jmeno, false, c.strojnik from public.clenove c join auth.users u on u.id = c.user_id where c.obec_id = p_obec
    union all select p.email, p.role, p.jmeno, true, p.strojnik from public.pozvanky p where p.obec_id = p_obec order by 3, 1;
end $$;

drop function public.nastav_clena(uuid, text, text, text);
create function public.nastav_clena(p_obec uuid, p_email text, p_role text, p_jmeno text default '', p_strojnik boolean default null) returns void
language plpgsql security definer set search_path = '' as $$
declare m text := lower(trim(p_email)); u uuid; j text := coalesce(trim(p_jmeno), ''); st boolean;
begin
  if not (public.ma_roli(p_obec, '{velitel}') or public.jsem_spravce()) then raise exception 'Nemáte oprávnění'; end if;
  if m !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Neplatný e-mail'; end if;
  select id into u from auth.users where lower(email) = m and email_confirmed_at is not null;
  if u = auth.uid() and not public.jsem_spravce() and not exists (select 1 from public.clenove c where c.obec_id = p_obec and c.user_id = u and c.role = p_role) then
    raise exception 'Vlastní roli změnit nemůžete'; end if;
  st := coalesce(p_strojnik, (select c.strojnik from public.clenove c where c.obec_id = p_obec and c.user_id = u), false) and p_role in ('velitel','schvalovatel','hasic');
  delete from public.pozvanky where obec_id = p_obec and email = m;
  if p_role is null then delete from public.clenove where obec_id = p_obec and user_id = u;
  elsif u is null then insert into public.pozvanky (obec_id, email, role, jmeno, strojnik) values (p_obec, m, p_role, j, st);
  else insert into public.clenove (obec_id, user_id, role, jmeno, strojnik) values (p_obec, u, p_role, j, st)
    on conflict (obec_id, user_id) do update set role = excluded.role, jmeno = excluded.jmeno, strojnik = excluded.strojnik;
  end if;
end $$;

revoke execute on function public.smi_pohotovost(uuid, uuid), public.pohotovost_uklid(), public.strojnici(uuid), public.seznam_clenu(uuid), public.nastav_clena(uuid, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.smi_pohotovost(uuid, uuid), public.strojnici(uuid), public.seznam_clenu(uuid), public.nastav_clena(uuid, text, text, text, boolean) to authenticated;
commit;
notify pgrst, 'reload schema';
select 'Hotovo, kalendář strojníků je připravený' as vysledek;
