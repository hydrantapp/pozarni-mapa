// Pohotovost strojníků: výpočty a obrazovka. Data: { lide, dny, tyden, min }.
const dva = n => String(n).padStart(2, '0');
export const klic = d => `${d.getFullYear()}-${dva(d.getMonth() + 1)}-${dva(d.getDate())}`;
export const datum = k => { const [r, m, d] = k.split('-').map(Number); return new Date(r, m - 1, d, 12); };
export const posun = (k, n) => { const d = datum(k); d.setDate(d.getDate() + n); return klic(d); };
const DNY = ['Pondělí', 'Úterý', 'Středa', 'Čtvrtek', 'Pátek', 'Sobota', 'Neděle'], dow = k => (datum(k).getDay() + 6) % 7 + 1;
const hm = t => (t || '').slice(0, 5), minut = t => +t.slice(0, 2) * 60 + +t.slice(3, 5);
export const stavDne = (K, u, k) => K.dny.find(d => d.user_id === u && d.den === k) || K.tyden.find(t => t.user_id === u && t.den === dow(k)) || null;
export function souhrn(K, k) { let plny = 0, cast = 0; for (const l of K.lide) { const s = stavDne(K, l.user_id, k)?.stav; if (s === 'ano') plny++; else if (s === 'cast') cast++; } return { plny, cast, b: plny >= K.min ? 'ok' : plny + cast ? 'malo' : 'nic' }; }
// "jen část" může jít přes půlnoc a patří ke dni, kdy začíná
export function ted(K, t = new Date()) {
  const k = klic(t), m = t.getHours() * 60 + t.getMinutes();
  return K.lide.filter(l => { const s = stavDne(K, l.user_id, k), v = stavDne(K, l.user_id, posun(k, -1));
    if (s?.stav === 'ano') return true;
    if (s?.stav === 'cast') { const a = minut(s.od), b = minut(s.do); if (a < b ? m >= a && m < b : m >= a) return true; }
    return v?.stav === 'cast' && minut(v.od) > minut(v.do) && m < minut(v.do) && s?.stav !== 'ne'; });
}
const popis = s => !s ? 'nevyplněno' : s.stav === 'ano' ? 'může' : s.stav === 'ne' ? 'nemůže' : `může ${hm(s.od)}–${hm(s.do)}`;
const pekne = k => datum(k).toLocaleDateString('cs-CZ', { weekday: 'long', day: 'numeric', month: 'long' });
const casy = (id, s) => `<div class="casy"><label for="${id}-od">Od<input id="${id}-od" type="time" value="${hm(s?.od) || '18:00'}"></label><label for="${id}-do">Do<input id="${id}-do" type="time" value="${hm(s?.do) || '06:00'}"></label></div>`;

export function obrazovka(K, S, { esc, ic, velitel, online }) {
  const dnes = klic(new Date()), ja = K.lide.find(l => l.ja), n = ted(K), hned = n.length >= K.min ? 'ok' : n.length ? 'malo' : 'nic';
  if (S.tyden) return `<div><button data-k="zpet">Zpět na kalendář</button></div><h2>Můj pravidelný týden</h2><p>Vyplňte jednou, platí pro každý týden. Jednotlivé dny pak změníte v kalendáři.</p><form id="ftyden">${DNY.map((d, i) => { const s = K.tyden.find(t => t.user_id === ja.user_id && t.den === i + 1); return `<div class="tden"><label for="t${i}">${d}<select id="t${i}">${[['', 'Nevyplněno'], ['ano', 'Můžu celý den'], ['ne', 'Nemůžu'], ['cast', 'Jen část dne']].map(([v, t]) => `<option value="${v}" ${(s?.stav || '') === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label><div data-casy="t${i}" ${s?.stav === 'cast' ? '' : 'hidden'}>${casy('t' + i, s)}</div></div>`; }).join('')}<p class="soft">Čas může jít přes půlnoc, třeba od 18:00 do 06:00.</p><div><button class="go">Uložit týden</button></div></form>`;
  if (S.vice) return `<div><button data-k="zpet">Zpět na kalendář</button></div><h2>Víc dní najednou</h2><form id="fvice"><label for="v-od">Od<input id="v-od" type="date" min="${dnes}" value="${dnes}" required></label><label for="v-do">Do, včetně<input id="v-do" type="date" min="${dnes}" value="${posun(dnes, 6)}" required></label><label for="v-stav">Co platí<select id="v-stav"><option value="ne">Nemůžu, třeba dovolená</option><option value="ano">Můžu</option><option value="">Vrátit na pravidelný týden</option></select></label><div><button class="go">Uložit</button></div></form>`;
  const [r, m] = (S.mesic || dnes.slice(0, 7)).split('-').map(Number), prvni = `${r}-${dva(m)}-01`, poc = new Date(r, m, 0).getDate();
  // v aktuálním měsíci se začíná tímto týdnem, minulé týdny by jen zabíraly místo
  const zac = prvni.slice(0, 7) === dnes.slice(0, 7) ? Math.max(1, +dnes.slice(8) - dow(dnes) + 1) : 1;
  const prazdne = Array.from({ length: 7 }, (_, i) => posun(dnes, i)).filter(k => !souhrn(K, k).plny && !souhrn(K, k).cast);
  const bunka = d => { const k = `${r}-${dva(m)}-${dva(d)}`, s = souhrn(K, k), me = ja && stavDne(K, ja.user_id, k)?.stav, min = k < dnes;
    return `<button data-den="${k}" class="${min ? 'min' : s.b}" ${min ? 'disabled' : ''} aria-pressed="${S.den === k}" aria-label="${pekne(k)}, celý den ${s.plny}, část dne ${s.cast}${me ? ', vy: ' + popis(stavDne(K, ja.user_id, k)) : ''}"${k === dnes ? ' aria-current="date"' : ''}><span>${d}</span><b>${min ? '' : s.plny + (s.cast ? '+' + s.cast : '')}</b><i>${min ? '' : { ano: '✓', ne: '✕', cast: '◐' }[me] || ''}</i></button>`; };
  const radek = l => { const s = stavDne(K, l.user_id, S.den), muze = online && (l.ja || velitel);
    return `<div class="sden"><p><b>${esc(l.jmeno)}${l.ja ? ' (vy)' : ''}</b> <span class="soft">${popis(s)}</span></p>${muze ? `<div class="tri">${[['ano', 'Můžu'], ['ne', 'Nemůžu'], ['cast', 'Část']].map(([v, t]) => `<button data-stav="${v}" data-kdo="${l.user_id}" aria-pressed="${s?.stav === v}">${l.ja ? t : t.replace('žu', 'že')}</button>`).join('')}</div>${S.cast === l.user_id ? `<form id="fcast">${casy('c', s?.stav === 'cast' ? s : null)}<div><button class="go">Uložit čas</button></div></form>` : ''}` : ''}</div>`; };
  return `<h2>Strojníci</h2>${K.lide.length ? `<div class="hned ${hned}"><big>${n.length}</big><div><b>teď k dispozici</b><span>${n.length ? n.map(l => esc(l.jmeno)).join(', ') : 'nikdo to nemá vyplněné'}</span></div></div>` : `<p class="warn">Zatím tu není žádný strojník. ${velitel ? 'Označíte je ve Správě: klepněte na člověka a zaškrtněte Strojník.' : 'Označí je velitel ve Správě.'}</p>`}`
    + (K.lide.length && prazdne.length ? `<p class="warn"><b>V příštích 7 dnech nikdo:</b> ${prazdne.map(k => datum(k).toLocaleDateString('cs-CZ', { weekday: 'short', day: 'numeric', month: 'numeric' })).join(', ')}</p>` : '')
    + (ja && online ? `<div class="row"><button data-k="tyden">Můj pravidelný týden</button><button data-k="vice">Víc dní najednou</button></div>` : '')
    + (K.lide.length ? `<div class="mes"><button data-k="-" aria-label="Předchozí měsíc" ${prvni.slice(0, 7) <= dnes.slice(0, 7) ? 'disabled' : ''}>‹</button><h3>${new Date(r, m - 1, 1).toLocaleDateString('cs-CZ', { month: 'long', year: 'numeric' })}</h3><button data-k="+" aria-label="Další měsíc">›</button></div><div class="kal">${['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne'].map(d => `<span>${d}</span>`).join('')}${'<span></span>'.repeat(dow(`${r}-${dva(m)}-${dva(zac)}`) - 1)}${Array.from({ length: poc - zac + 1 }, (_, i) => bunka(zac + i)).join('')}</div>`
      + (S.den ? `<div id="denbox"><h3>${pekne(S.den)}</h3>${K.lide.map(radek).join('')}</div>` : '<p>Klepněte na den a uvidíte, kdo může.</p>')
      + `<p class="soft">Číslo je počet strojníků na celý den, za plusem jen na část dne.${ja ? ' Znak dole je vaše odpověď: ✓ můžu, ✕ nemůžu, ◐ část.' : ''} Zelená: aspoň ${K.min}. Oranžová: méně. Červená: nikdo.</p>` : '')
    + (velitel && online ? `<label for="k-min">Den je v pořádku, když může aspoň<select id="k-min">${[1, 2, 3, 4, 5].map(x => `<option ${x === K.min ? 'selected' : ''}>${x}</option>`).join('')}</select></label>` : '')
    + '<p class="soft">Kalendář vidí jen velitel a hasiči této jednotky. Je to přehled, nenahrazuje oficiální plán služeb ani svolávání.</p>';
}
