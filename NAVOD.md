# Požární mapa: spuštění pro Zubří

Potřebujete tři účty: **GitHub** (kód a web), **Supabase** (databáze) a **službu na odesílání e-mailů** (přihlašovací kódy).
Účty založte pod obcí nebo spolkem, ne pod soukromým e-mailem, a zapněte dvoufázové ověření.

## 1. Databáze (Supabase)
1. Založte projekt a zvolte region v EU (např. Frankfurt).
2. V **SQL Editor** spusťte celý soubor `supabase/01_schema.sql`.
3. V souboru `supabase/02_zubri.sql` přepište e-mail na svůj a spusťte ho také. Budete první velitel.
   Do veřejného repozitáře pak svůj e-mail nenahrávejte.
4. Přihlaste se poprvé do aplikace a potom spusťte `supabase/03_sprava.sql`. Stane se z vás správce aplikace.
5. Nakonec spusťte `supabase/04_obce.sql` (úprava a mazání obcí) a `supabase/05_vypomoc.sql` (výpomoc sousedů) a `supabase/06_strojnici.sql` (kalendář strojníků).

## 2. E-maily s kódem
1. V Supabase otevřete **Authentication > Emails > SMTP Settings** a vyplňte údaje od své e-mailové služby.
   Bez toho Supabase posílá jen 2 e-maily za hodinu a jen členům projektu.
2. V **Email Templates** upravte šablony **Magic link** i **Confirm signup**, aby obsahovaly kód:
   `<h2>Požární mapa</h2><p>Váš přihlašovací kód: <b>{{ .Token }}</b></p>`

## 3. Propojení
V nastavení projektu Supabase (API) zkopírujte adresu projektu a klíč **publishable** (dříve `anon`) do `web/config.js`.
Klíče `secret` a `service_role` nikam nevkládejte ani neposílejte. Obcházejí všechna práva.

## 4. Web (GitHub Pages)
1. Založte repozitář s větví `main`. Na bezplatném účtu musí být veřejný; nic tajného v něm není.
2. Nahrajte **obsah** této složky přes GitHub Desktop, včetně skryté složky `.github`.
3. V **Settings > Pages** zvolte zdroj **GitHub Actions**.
4. V záložce **Actions** spusťte **Nasazení**. Vytvoří mapu Zubří a vypíše adresu webu. Každé pondělí se mapa sama obnoví.
   GitHub plánované běhy vypne po 60 dnech bez změny v repozitáři; pak je zapněte tlačítkem v Actions.

## 5. První přihlášení
1. Otevřete adresu, přihlaste se e-mailem z kroku 1 a ověřte, že v účtu vidíte „Velitel“.
2. V záložce **Správa** přidejte další lidi. Oprávnění dostanou při prvním přihlášení.
3. Na telefonu dejte v nabídce prohlížeče **Přidat na plochu** a v účtu **Stáhnout do telefonu**.

## Role
| Role | Voda | Objekty | Uzávěry, klíče, plány | Lidé |
|---|---|---|---|---|
| Veřejnost bez přihlášení | čte | ne | ne | ne |
| Občan | čte, přidává k ověření | ne | ne | ne |
| Starosta, úředník obce | čte, přidává | čte | ne | ne |
| Hasič, jen čte | čte, přidává | čte | čte | ne |
| Hasič, může schvalovat | schvaluje | čte | čte | ne |
| Velitel | schvaluje | upravuje | upravuje | spravuje |

## Než vložíte skutečné údaje o budovách
- Písemný souhlas vlastníka a obce, dohoda kdo data spravuje, konzultace s pověřencem pro ochranu osobních údajů.
- Text o zpracování osobních údajů pro občany (e-mail, poloha hydrantu, fotka). V aplikaci zatím chybí.
- Nezávislá kontrola zabezpečení. Do té doby zadávejte jen zkušební údaje.
- Placený tarif databáze: bezplatný se po týdnu bez použití uspí a nemá automatické zálohy.
- Zkouška bez signálu na každém telefonu a tabletu, který se má používat.

## Další obec
Správce aplikace: **Správa > Přidat obec**. Klepnutím na obec v seznamu ji upravíte nebo smažete. Smazání je nevratné. Mapu do telefonu a trasy vytvoří další nasazení: každé pondělí samo, nebo hned v **Actions > Nasazení > Run workflow**. Do té doby se ukazuje online mapa a vzdálenost vzdušnou čarou.

## Návod v aplikaci
Otazník v hlavičce provede uživatele menu podle jeho role. Texty jsou v souboru `web/navod.js`.

## Výpomoc sousedů
- **Voda:** při zásahu se nabízejí i zdroje sousedních obcí v aplikaci, asi do 8 km od středu obce. Upravit je může jen jejich obec.
- **Objekty:** velitel je ve **Správa > Výpomoc sousedů** zpřístupní hasičům jiné obce, nejdéle na 7 dní. Ukončené sdílení zůstává v databázi jako záznam (tabulka `sdileni`).
- Stažená kopie v telefonu bez signálu zmizí nejpozději na konci doby. Technicky zdatný člověk si ale může obsah uložit jinak, sdílejte proto jen to, co je potřeba.

## Kalendář strojníků
Velitel ve **Správě** označí člověka jako strojníka. Kalendář vidí jen role velitel a hasič dané obce. Do telefonu se neukládá, potřebuje připojení. Záznamy starší než 60 dní se samy mažou.

## Trasy
Počítají se v telefonu z uložené mapy, i bez signálu. Neznají uzavírky, jednosměrky ani nosnost mostů. Vzdálenost je orientační.

## Jak to funguje bez signálu
- Voda se ukládá sama při každém připojení. Mapu, objekty a plány stáhne tlačítko v účtu.
- Objekty a plány jsou v telefonu zašifrované heslem. Odebraný člověk ztratí přístup hned na serveru; zašifrovaná kopie se z telefonu smaže, až se s přihlášeným účtem znovu připojí.
- Nové hydranty a kontroly čekají v telefonu. Když zdroj mezitím změní někdo jiný, starší změna ho nepřepíše.
- iPhone může data webu po delší době bez použití smazat. Před službou aplikaci otevřete a zkontrolujte čas aktualizace v hlavičce.

## Zkoušky
Ve složce `test`: `npm install`, pak `node prava.mjs` ověří práva v databázi. `server.mjs` a `e2e.py` (Playwright) projdou celou aplikaci včetně výpadku signálu.

## Použité součásti
Leaflet (BSD-2), PMTiles a protomaps-leaflet (BSD-3), supabase-js (MIT), písmo Barlow (OFL). Vyhledávání obcí Nominatim. Mapová data © přispěvatelé OpenStreetMap (ODbL).
