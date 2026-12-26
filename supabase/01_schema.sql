-- Požární mapa: databáze pro více obcí. Spusťte jednou v Supabase > SQL Editor.
create table public.obce (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,40}$'),
  nazev text not null,
  lat double precision not null, lng double precision not null, zoom int not null default 15
);
create table public.clenove (
  obec_id uuid not null references public.obce on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role text not null check (role in ('velitel','schvalovatel','hasic','urednik')),
  primary key (obec_id, user_id)
);
create table public.pozvanky (
  obec_id uuid not null references public.obce on delete cascade,
  email text not null check (email = lower(email)),
  role text not null check (role in ('velitel','schvalovatel','hasic','urednik')),
  primary key (obec_id, email)
);
create table public.voda (
  id uuid primary key default gen_random_uuid(),
  obec_id uuid not null references public.obce on delete cascade,
  typ text not null default 'H' check (typ in ('H','N','R')),
  nazev text not null check (length(nazev) between 1 and 60),
  lat double precision not null check (lat between 48 and 51.2),
  lng double precision not null check (lng between 12 and 19),
  presnost int, parametry text not null default '' check (length(parametry) <= 100),
  popis text not null default '' check (length(popis) <= 300),
  hlaseno text not null default 'nevim' check (hlaseno in ('ok','zavada','nevim')),
  stav text not null default 'neovereno' check (stav in ('neovereno','schvaleno','zavada')),
  urceny boolean not null default false,
  kontrola timestamptz, foto text,
  od_obcana boolean not null default false,
  zadal uuid references auth.users on delete set null,
  vytvoreno timestamptz not null default now(), zmeneno timestamptz not null default now()
);
create index on public.voda (obec_id);
create index on public.voda (zadal, vytvoreno);
create table public.kontroly (
  id bigint generated always as identity primary key,
  voda_id uuid not null references public.voda on delete cascade,
  obec_id uuid not null references public.obce on delete cascade,
  kdo uuid references auth.users on delete set null,
  stav text not null, popis text, kdy timestamptz not null, zapsano timestamptz not null default now()
);
create table public.objekty (
  id uuid primary key default gen_random_uuid(),
  obec_id uuid not null references public.obce on delete cascade,
  nazev text not null check (length(nazev) between 1 and 60),
  lat double precision not null, lng double precision not null,
  prijezd text not null default '', osoby text not null default '', rizika text not null default '',
  zmeneno timestamptz not null default now(),
  unique (id, obec_id)
);
-- Citlivé údaje jsou zvlášť, aby je databáze úředníkovi vůbec neposlala.
create table public.objekty_citlive (
  objekt_id uuid primary key, obec_id uuid not null,
  plyn text not null default '', voda text not null default '', elektrina text not null default '',
  klice text not null default '', kontakt text not null default '',
  foreign key (objekt_id, obec_id) references public.objekty (id, obec_id) on delete cascade
);
create table public.plany (
  id uuid primary key default gen_random_uuid(),
  objekt_id uuid not null, obec_id uuid not null,
  nazev text not null check (length(nazev) between 1 and 40),
  cesta text not null, sirka int not null, vyska int not null,
  znacky jsonb not null default '[]' check (jsonb_typeof(znacky) = 'array'),
  foreign key (objekt_id, obec_id) references public.objekty (id, obec_id) on delete cascade
);

-- Role ----------------------------------------------------------------
create function public.ma_roli(p_obec uuid, p_role text[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.clenove c
    where c.obec_id = p_obec and c.user_id = auth.uid() and c.role = any (p_role)) $$;

create function public.moje_clenstvi() returns table (obec_id uuid, role text)
language plpgsql security definer set search_path = '' as $$
declare m text;
begin
  select lower(u.email) into m from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null;
  if m is not null then
    insert into public.clenove (obec_id, user_id, role)
      select p.obec_id, auth.uid(), p.role from public.pozvanky p where p.email = m
      on conflict on constraint clenove_pkey do update set role = excluded.role;
    delete from public.pozvanky p where p.email = m;
  end if;
  return query select c.obec_id, c.role from public.clenove c where c.user_id = auth.uid();
end $$;

create function public.seznam_clenu(p_obec uuid) returns table (email text, role text, ceka boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.ma_roli(p_obec, '{velitel}') then raise exception 'Nemáte oprávnění'; end if;
  return query select u.email::text, c.role, false from public.clenove c join auth.users u on u.id = c.user_id where c.obec_id = p_obec
    union all select p.email, p.role, true from public.pozvanky p where p.obec_id = p_obec order by 1;
end $$;

create function public.nastav_clena(p_obec uuid, p_email text, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
declare m text := lower(trim(p_email)); u uuid;
begin
  if not public.ma_roli(p_obec, '{velitel}') then raise exception 'Nemáte oprávnění'; end if;
  select id into u from auth.users where lower(email) = m and email_confirmed_at is not null;
  if u = auth.uid() then raise exception 'Vlastní roli změnit nemůžete'; end if;
  delete from public.pozvanky where obec_id = p_obec and email = m;
  if p_role is null then delete from public.clenove where obec_id = p_obec and user_id = u;
  elsif u is null then insert into public.pozvanky values (p_obec, m, p_role);
  else insert into public.clenove values (p_obec, u, p_role) on conflict (obec_id, user_id) do update set role = excluded.role;
  end if;
end $$;

-- Pravidla pro vodní zdroje --------------------------------------------
create function public.voda_vlozeni() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if; -- hromadný import správcem databáze
  perform pg_advisory_xact_lock(hashtext(auth.uid()::text));
  new.zadal := auth.uid();
  new.od_obcana := not public.ma_roli(new.obec_id, '{velitel,schvalovatel,hasic,urednik}');
  new.stav := 'neovereno'; new.urceny := false; new.kontrola := null;
  new.vytvoreno := now(); new.zmeneno := now();
  if new.foto is not null and new.foto not like new.obec_id || '/' || auth.uid() || '/%' then raise exception 'Neplatná fotografie'; end if;
  if new.od_obcana and (select count(*) from public.voda v where v.zadal = auth.uid() and v.vytvoreno > now() - interval '1 day') >= 20 then
    raise exception 'Denní limit je 20 hydrantů'; end if;
  return new;
end $$;
create trigger voda_vlozeni before insert on public.voda for each row execute function public.voda_vlozeni();

create function public.voda_uprava() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if;
  new.id := old.id; new.obec_id := old.obec_id; new.zadal := old.zadal; new.od_obcana := old.od_obcana;
  new.vytvoreno := old.vytvoreno; new.foto := old.foto; new.hlaseno := old.hlaseno; new.zmeneno := clock_timestamp();
  if new.stav <> 'neovereno' then
    new.kontrola := least(coalesce(new.kontrola, now()), now());
    if old.kontrola is not null and new.kontrola < old.kontrola then raise exception 'Novější kontrola už je zapsaná'; end if;
    if new.kontrola is distinct from old.kontrola or new.stav <> old.stav then
      insert into public.kontroly (voda_id, obec_id, kdo, stav, popis, kdy) values (old.id, old.obec_id, auth.uid(), new.stav, new.popis, new.kontrola);
    end if;
  end if;
  return new;
end $$;
create trigger voda_uprava before update on public.voda for each row execute function public.voda_uprava();

-- Kdo co smí ------------------------------------------------------------
alter table public.obce enable row level security;
alter table public.clenove enable row level security;
alter table public.pozvanky enable row level security;
alter table public.voda enable row level security;
alter table public.kontroly enable row level security;
alter table public.objekty enable row level security;
alter table public.objekty_citlive enable row level security;
alter table public.plany enable row level security;

revoke all on public.obce, public.clenove, public.pozvanky, public.voda, public.kontroly, public.objekty, public.objekty_citlive, public.plany from anon, authenticated;
grant select on public.obce to anon, authenticated;
-- sloupec "zadal" se schválně neposílá; cesta fotky obsahuje jen náhodné číslo účtu, ne jméno ani e-mail
grant select (id, obec_id, typ, nazev, lat, lng, presnost, parametry, popis, hlaseno, stav, urceny, kontrola, foto, od_obcana, vytvoreno, zmeneno) on public.voda to anon, authenticated;
grant insert (id, obec_id, typ, nazev, lat, lng, presnost, popis, hlaseno, foto) on public.voda to authenticated;
grant update (typ, nazev, lat, lng, parametry, popis, stav, urceny, kontrola) on public.voda to authenticated;
grant delete on public.voda to authenticated;
grant select on public.kontroly to authenticated;
grant select, insert, update, delete on public.objekty, public.objekty_citlive, public.plany to authenticated;

create policy cteni on public.obce for select to anon, authenticated using (true);
create policy cteni on public.voda for select to anon, authenticated using (true);
create policy pridani on public.voda for insert to authenticated with check (true);
create policy uprava on public.voda for update to authenticated using (public.ma_roli(obec_id, '{velitel,schvalovatel}')) with check (public.ma_roli(obec_id, '{velitel,schvalovatel}'));
create policy smazani on public.voda for delete to authenticated using (public.ma_roli(obec_id, '{velitel,schvalovatel}'));
create policy cteni on public.kontroly for select to authenticated using (public.ma_roli(obec_id, '{velitel,schvalovatel}'));
create policy cteni on public.objekty for select to authenticated using (public.ma_roli(obec_id, '{velitel,schvalovatel,hasic,urednik}'));
create policy zapis on public.objekty for all to authenticated using (public.ma_roli(obec_id, '{velitel}')) with check (public.ma_roli(obec_id, '{velitel}'));
create policy cteni on public.objekty_citlive for select to authenticated using (public.ma_roli(obec_id, '{velitel,schvalovatel,hasic}'));
create policy zapis on public.objekty_citlive for all to authenticated using (public.ma_roli(obec_id, '{velitel}')) with check (public.ma_roli(obec_id, '{velitel}'));
create policy cteni on public.plany for select to authenticated using (public.ma_roli(obec_id, '{velitel,schvalovatel,hasic}'));
create policy zapis on public.plany for all to authenticated using (public.ma_roli(obec_id, '{velitel}')) with check (public.ma_roli(obec_id, '{velitel}'));

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.ma_roli(uuid, text[]) to anon, authenticated;
grant execute on function public.moje_clenstvi(), public.seznam_clenu(uuid), public.nastav_clena(uuid, text, text) to authenticated;

-- Soubory: obě složky jsou soukromé, cesta začíná id obce -----------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('fotky', 'fotky', false, 3000000, '{image/jpeg}'), ('plany', 'plany', false, 6000000, '{image/jpeg}');
create function public.obec_souboru(p_cesta text) returns uuid language sql immutable set search_path = '' as $$
  select case when split_part(p_cesta, '/', 1) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then split_part(p_cesta, '/', 1)::uuid end $$;
create function public.foto_verejne(p_cesta text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.voda v where v.foto = p_cesta and v.stav <> 'neovereno') $$;
revoke execute on function public.obec_souboru(text), public.foto_verejne(text) from public;
grant execute on function public.obec_souboru(text), public.foto_verejne(text) to anon, authenticated;
create policy fotky_cteni on storage.objects for select to anon, authenticated using (bucket_id = 'fotky' and
  (public.foto_verejne(name) or split_part(name, '/', 2) = auth.uid()::text or public.ma_roli(public.obec_souboru(name), '{velitel,schvalovatel,hasic,urednik}')));
create policy fotky_nahrani on storage.objects for insert to authenticated with check (bucket_id = 'fotky' and
  split_part(name, '/', 2) = auth.uid()::text and exists (select 1 from public.obce o where o.id = public.obec_souboru(name)));
create policy fotky_smazani on storage.objects for delete to authenticated using (bucket_id = 'fotky' and public.ma_roli(public.obec_souboru(name), '{velitel,schvalovatel}'));
create policy plany_cteni on storage.objects for select to authenticated using (bucket_id = 'plany' and public.ma_roli(public.obec_souboru(name), '{velitel,schvalovatel,hasic}'));
create policy plany_nahrani on storage.objects for insert to authenticated with check (bucket_id = 'plany' and public.ma_roli(public.obec_souboru(name), '{velitel}'));
create policy plany_smazani on storage.objects for delete to authenticated using (bucket_id = 'plany' and public.ma_roli(public.obec_souboru(name), '{velitel}'));
