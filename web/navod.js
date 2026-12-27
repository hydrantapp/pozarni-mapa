// Průvodce aplikací: kroky podle role. cil = co se zvýrazní, tab = záložka, ucet = obrazovka účtu.
const BARVY = 'Zelená je zkontrolovaná a funkční voda. Červená s vykřičníkem má závadu. Oranžová s otazníkem čeká na ověření, na tu se nespoléhejte.';
const UCET = { ucet: true, cil: '#foff .go', n: 'Bez signálu', t: 'Tady si stáhnete mapu do telefonu. Vyzkoušejte to doma: zapněte režim letadlo a aplikaci znovu otevřete.' };
const STAV = { cil: '#stav', n: 'Jak stará jsou data', t: 'Tady vždy vidíte čas poslední aktualizace a jestli něco čeká na odeslání. Před službou se sem podívejte.' };
const VLOZ = 'Hydrant přidáte v pěti krocích: Moje poloha, srovnat značku na mapě, Potvrdit polohu, fotka a popis, odeslat.';

export function kroky({ role, spravce, prihlasen, jmeno }) {
  const k = [], velitel = role === 'velitel', cte = ['velitel', 'schvalovatel', 'hasic'].includes(role), overuje = velitel || role === 'schvalovatel';
  k.push({ n: role ? 'Vaše role: ' + jmeno : 'Vítejte', t: role ? 'Projdeme všechno, co v aplikaci můžete dělat. Zabere to asi minutu a kdykoli to můžete zavřít.' : 'Mapa ukazuje, kde je v obci voda pro hasiče. Můžete pomoct tím, že přidáte hydrant, který na ní chybí.' });
  k.push({ tab: 'w', cil: '.map', n: 'Mapa a barvy', t: BARVY + ' Klepnutím na značku otevřete podrobnosti.' });
  if (role) k.push({ tab: 'z', cil: '[data-tab=z]', n: 'Zásah', t: 'Hlavní obrazovka při požáru. Klepnete do mapy, kde hoří, a ukáže se nejbližší funkční voda, trasa po cestě a počet hadic.' },
    { tab: 'z', cil: '[data-act=incgps]', n: 'Když stojíte na místě', t: 'Tohle tlačítko použije polohu telefonu. Pod výsledkem najdete i navigaci. Trasa v aplikaci nezná uzavírky, provoz ukáže až navigace.' });
  k.push({ tab: 'w', cil: '[data-act=pridat]', n: 'Přidat hydrant', t: VLOZ + (prihlasen ? '' : ' Nejdřív se přihlásíte e-mailem.') + (role ? '' : ' Zezelená, až ho hasiči zkontrolují na místě.') });
  if (role) k.push({ tab: 'w', cil: '#filter', n: 'Seznam vody', t: 'Vyberte třeba jen závady nebo kontroly starší než rok. Tlačítkem Stáhnout tabulku dostanete seznam pro Excel.' });
  if (overuje) k.push({ tab: 'w', cil: '[data-tab=w]', n: 'Ověření a kontroly', t: 'Číslo u Vody říká, kolik hydrantů čeká na ověření. Otevřete hydrant, zkontrolujte ho na místě a zvolte Je funkční, nebo Má závadu. Funguje to i bez signálu.' });
  if (role) k.push({ tab: 'o', cil: '[data-tab=o]', n: 'Objekty', t: cte ? 'Karty budov: příjezd, rizika, uzávěry, klíče, kontakty a plány pater. Značky v plánu ukážou, kde co je.' : 'Karty budov se základními údaji. Klíče, uzávěry a plány vidí jen hasiči.' });
  if (velitel) k.push({ tab: 'o', cil: '[data-act=pridat]', n: 'Nová karta a plány', t: 'Založíte objekt a po uložení k němu nahrajete plány pater. V otevřeném plánu tlačítkem Přidat značku označíte uzávěry, vstupy a nebezpečí.' });
  if (cte) k.push({ tab: 'k', cil: '[data-tab=k]', n: 'Kalendář strojníků', t: 'Kdo z řidičů techniky je k dispozici teď a v dalších dnech. Strojník klepne na den a zvolí Můžu, Nemůžu nebo Část. Vidí to jen vaše jednotka.' });
  if (velitel || spravce) k.push({ tab: 's', cil: '[data-act=novyclen]', n: 'Lidé a oprávnění', t: 'Přidáte člověka podle e-mailu a zvolíte roli. Klepnutím na jméno ji později změníte, označíte strojníka nebo přístup odeberete. Pozvánka se sama neposílá.' });
  if (velitel) k.push({ tab: 's', cil: '[data-act=novesdil]', n: 'Výpomoc sousedů', t: 'Na omezenou dobu ukážete své objekty hasičům z jiné obce. Přístup skončí sám, nebo ho ukončíte dřív.' });
  if (spravce) k.push({ tab: 's', cil: '[data-act=novaobec]', n: 'Obce', t: 'Přidáte další obec. Klepnutím na obec v seznamu ji upravíte, otevřete nebo smažete. Smazání nejde vrátit.' });
  k.push(cte ? { ...UCET, t: 'Tady si stáhnete mapu, objekty a plány do telefonu. Citlivé karty chrání heslo, které si zvolíte. Bez něj se neotevřou, tak si ho zapamatujte.' } : UCET, STAV);
  k.push({ cil: '#napoveda', n: 'To je všechno', t: 'Návod si kdykoli pustíte znovu tímhle otazníkem. Při skutečném požáru volejte 150 nebo 112.' });
  return k;
}
