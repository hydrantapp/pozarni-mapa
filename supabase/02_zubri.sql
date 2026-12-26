-- Založí Zubří a pozve prvního velitele. NEJDŘÍV přepište e-mail na posledním řádku.
insert into public.obce (slug, nazev, lat, lng, zoom) values ('zubri', 'Zubří', 49.4662, 18.0925, 15);
insert into public.pozvanky (obec_id, email, role)
select id, lower('polaceksimon3@gmail.com'), 'velitel' from public.obce where slug = 'zubri';
