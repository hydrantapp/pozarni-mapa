import { URL_DB, KLIC, OBEC } from './config.js';
import { ic, IC, MK } from './ikony.js';
import * as U from './uloziste.js';

const $ = i => document.getElementById(i);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const TYPY = { H: 'Hydrant', N: 'Požární nádrž', R: 'Rybník' };
const ST = { schvaleno: ['Schváleno', 'ok'], zavada: ['Závada', 'bad'], neovereno: ['Neověřeno', 'new'] };
const HL = { ok: 'vypadá v pořádku', zavada: 'je poškozený nebo nepřístupný', nevim: 'neví' };
const ROLE = { velitel: 'Velitel', schvalovatel: 'Hasič, může schvalovat', hasic: 'Hasič, jen čte', urednik: 'Úředník obce' };
const ZAKL = [['prijezd', 'Příjezd'], ['osoby', 'Osoby'], ['rizika', 'Rizika']];
const CITL = [['plyn', 'Uzávěr plynu'], ['voda', 'Uzávěr vody'], ['elektrina', 'Vypnutí elektřiny'], ['klice', 'Klíče'], ['kontakt', 'Kontakt']];
const SL = 'id,obec_id,typ,nazev,lat,lng,presnost,parametry,popis,hlaseno,stav,urceny,kontrola,foto,od_obcana,vytvoreno,zmeneno';
const sb = URL_DB && KLIC ? supabase.createClient(URL_DB, KLIC) : null;

let obec = null, voda = [], objekty = null, role = null, user = null, cas = 0, online = false, cekaji = [], trezor = null, clenove = null;
const S = { tab: 'w', sheet: 'half', inc: null, sel: null, add: null, edit: false, filter: 'all', ucet: false, plan: null };
const slug = () => /^#[a-z0-9-]{2,40}$/.test(location.hash) ? location.hash.slice(1) : OBEC;
const muze = (...r) => r.includes(role), schvaluje = () => muze('velitel', 'schvalovatel'), citlive = () => muze('velitel', 'schvalovatel', 'hasic');
const den = t => t ? new Date(t).toLocaleDateString('cs-CZ') : 'nikdy';
const kdy = t => { const d = new Date(t), h = d.toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' }); return d.toDateString() === new Date().toDateString() ? 'dnes ' + h : den(t) + ' ' + h; };
const stare = w => w.kontrola && Date.now() - new Date(w.kontrola) > 365 * 864e5;
const chyba = m => Object.assign(Error(m), { vlastni: true });
const jeSit = e => !e?.vlastni && (!navigator.onLine || e instanceof TypeError || /fetch|network|load failed/i.test(e?.message || ''));
let tm; const toast = m => { $('toast').firstElementChild.textContent = m; $('toast').hidden = false; clearTimeout(tm); tm = setTimeout(() => $('toast').hidden = true, 6000); };
const q = async p => { const { data, error } = await p; if (error) throw error; return data; };
const vse = async f => { const r = []; for (let i = 0; ; i += 1000) { const d = await q(f().range(i, i + 999)); r.push(...d); if (d.length < 1000) return r; } };

/* ---------- mapa ---------- */
const map = L.map('map', { zoomControl: false, minZoom: 8, maxZoom: 19 }).setView([49.4662, 18.0925], 14);
L.control.zoom({ position: 'topright', zoomInTitle: 'Přiblížit', zoomOutTitle: 'Oddálit' }).addTo(map);
L.control.scale({ imperial: false }).addTo(map); map.attributionControl.setPrefix(false);
const OSM = '© <a href="https://www.openstreetmap.org/copyright">přispěvatelé OpenStreetMap</a>';
let podklad = null, stazena = null;
async function nactiMapu() {
  const s = slug(), blob = await U.cti('mapa:' + s).catch(() => 0), adr = `mapa/${s}.pmtiles`;
  stazena = blob?.cas || null;
  let zdroj = blob ? new pmtiles.PMTiles(new pmtiles.FileSource(new File([blob.data], s + '.pmtiles'))) : null;
  if (!zdroj && navigator.onLine) { try { if ((await fetch(adr, { method: 'HEAD' })).ok) zdroj = new pmtiles.PMTiles(new URL(adr, location.href).href); } catch { /* bez vlastní mapy */ } }
  podklad?.remove();
  podklad = zdroj ? protomapsL.leafletLayer({ url: zdroj, flavor: 'light', lang: 'cs', maxDataZoom: 15, attribution: OSM + ' · Protomaps' })
    : L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: OSM });
  podklad.addTo(map);
}
const vrstva = L.layerGroup().addTo(map), moje = L.layerGroup().addTo(map);
const far = () => $('map').classList.toggle('far', map.getZoom() < 16); map.on('zoomend', far);
const pin = (p, cls, txt, o = {}) => L.marker([p.lat, p.lng], { title: o.title || '', keyboard: !o.quiet, interactive: !o.quiet, zIndexOffset: o.z || 0, draggable: !!o.drag,
  icon: L.divIcon({ className: 'pin', iconSize: [44, 44], html: `<i class="${cls}"${o.t ? ` data-t="${o.t}"` : ''}>${txt}</i>${o.sub ? `<b>${esc(o.sub)}</b>` : ''}` }) }).addTo(vrstva);
const metru = (a, b) => Math.round(L.latLng(a.lat, a.lng).distanceTo([b.lat, b.lng]) / 5) * 5;
const blizko = p => voda.map(w => ({ w, d: metru(w, p) })).sort((a, b) => a.d - b.d);
const jeSel = (k, i) => S.sel?.k === k && S.sel.id === i.id ? ' sel' : '';
function kresli() {
  vrstva.clearLayers();
  if (S.tab === 'z' && S.inc) {
    const n = blizko(S.inc).find(a => a.w.stav === 'schvaleno');
    if (n) for (const [c, w] of [['#1b1715', 8], ['#ffd800', 4]]) L.polyline([[S.inc.lat, S.inc.lng], [n.w.lat, n.w.lng]], { color: c, weight: w, interactive: false }).addTo(vrstva);
    pin(S.inc, 'fire', '', { quiet: 1, z: -500 });
  }
  (objekty || []).forEach(o => pin(o, 'ob' + jeSel('o', o), ic('house'), { title: o.nazev }).on('click', () => S.add || vyber('o', o.id)));
  voda.forEach(w => pin(w, ST[w.stav][1] + jeSel('w', w), ic(w.typ), { t: { zavada: '!', neovereno: '?' }[w.stav], title: w.nazev + ', ' + ST[w.stav][0], sub: w.stav === 'neovereno' ? 'neověřeno' : '' }).on('click', () => S.add || vyber('w', w.id)));
  if (S.add?.lat != null) pin(S.add, 'fire', '', { drag: 1, z: 900, title: 'Přetažením opravíte polohu' }).on('dragend', e => { const p = e.target.getLatLng(); S.add.lat = p.lat; S.add.lng = p.lng; S.add.presnost = null; duplicita(); });
}
function ukaz() {
  if (S.tab === 'z' && S.inc && !S.sel) {
    const n = blizko(S.inc).find(a => a.w.stav === 'schvaleno'), b = L.latLngBounds([[S.inc.lat, S.inc.lng]]); if (n) b.extend([n.w.lat, n.w.lng]);
    map.fitBounds(b, { paddingTopLeft: [50, 80], paddingBottomRight: [70, 50], maxZoom: 17 });
  } else { const a = S.sel && (S.sel.k === 'w' ? voda : objekty || []).find(i => i.id === S.sel.id); if (a) map.panTo([a.lat, a.lng]); }
}
const poloha = () => new Promise((ok, no) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => {
  const r = { lat: p.coords.latitude, lng: p.coords.longitude, presnost: Math.round(p.coords.accuracy) };
  moje.clearLayers(); L.circle([r.lat, r.lng], { radius: r.presnost, weight: 1, fillOpacity: .12, interactive: false, className: 'kruh' }).addTo(moje);
  L.circleMarker([r.lat, r.lng], { radius: 6, color: '#fff', weight: 3, fillColor: '#0b5cab', fillOpacity: 1, interactive: false }).addTo(moje); ok(r);
}, e => no(chyba(e.code === 1 ? 'Povolte prosím aplikaci přístup k poloze v nastavení telefonu' : 'Polohu se nepodařilo zjistit, najeďte na místo ručně')), { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }) : no(chyba('Zařízení polohu neumí')));

/* ---------- data ---------- */
async function zCache() {
  const c = await U.cti('obec:' + slug()).catch(() => 0);
  if (c) { obec = c.obec; voda = c.voda; cas = c.cas; role = c.role; }
  cekaji = await U.fronta().catch(() => []); promitni();
  trezor = await U.cti('trezor:' + slug()).catch(() => null) || null;
}
// změny čekající na odeslání se hned ukážou i místně
function promitni() {
  for (const f of cekaji.filter(f => f.obec === obec?.id)) {
    if (f.druh === 'novy' && !voda.some(w => w.id === f.data.id)) voda.unshift({ parametry: '', urceny: false, kontrola: null, od_obcana: !role, vytvoreno: f.cas, stav: 'neovereno', ...f.data, ceka: true });
    if (f.druh === 'kontrola') { const w = voda.find(w => w.id === f.id); if (w) Object.assign(w, f.data, { ceka: true }); }
  }
}
let odesila = null;
const odesli = () => odesila ||= (async () => {
  for (const f of await U.fronta()) {
    if (f.uid !== user?.id) continue; // změny jiného účtu počkají na jeho přihlášení
    try {
      if (f.druh === 'novy') {
        if (f.foto) { const { error } = await sb.storage.from('fotky').upload(f.data.foto, f.foto, { contentType: 'image/jpeg' }); if (error && !/exists|duplicate/i.test(error.message)) throw error; }
        const { error } = await sb.from('voda').insert(f.data); if (error && error.code !== '23505') throw error;
      } else {
        const d = await q(sb.from('voda').update(f.data).eq('id', f.id).eq('zmeneno', f.zmeneno).select('id'));
        if (!d.length) toast('Zdroj mezitím změnil někdo jiný, vaše kontrola se nezapsala. Zkontrolujte ho prosím znovu.');
      }
      await U.zFronty(f.cas);
    } catch (e) {
      if (jeSit(e) || e.status >= 500 || e.statusCode >= 500 || /jwt|expired/i.test(e.message || '')) throw e;
      await U.zFronty(f.cas); toast('Neuloženo: ' + e.message);
    }
  }
})().finally(() => odesila = null);
let bezi = false;
async function obnov(tise = true) {
  if (!sb || bezi) return; bezi = true;
  try {
    const s = slug(), { data: { session } } = await sb.auth.getSession(); user = session?.user || user;
    if (session) await odesli();
    const o = (await q(sb.from('obce').select('*').eq('slug', s)))[0]; if (!o) throw chyba('Obec v databázi není');
    const novaVoda = await vse(() => sb.from('voda').select(SL).eq('obec_id', o.id).order('nazev').order('id'));
    if (session) {
      role = (await q(sb.rpc('moje_clenstvi'))).find(c => c.obec_id === o.id)?.role || null;
      if (!citlive() && trezor) { await U.smaz('trezor:' + s); trezor = null; }
      objekty = role ? await nactiObjekty(o.id) : null;
    } else { role = null; objekty = null; }
    if (s !== slug()) return;
    const prvni = !obec || obec.id !== o.id; obec = o; voda = novaVoda; cas = Date.now(); online = true;
    await U.uloz('obec:' + s, { obec: o, voda: novaVoda, cas, role }).catch(() => 0);
    cekaji = await U.fronta().catch(() => []); promitni();
    if (prvni) map.setView([o.lat, o.lng], o.zoom);
  } catch (e) { online = false; if (!tise || !jeSit(e)) toast(jeSit(e) ? 'Bez signálu, ukazuji uložená data' : e.message); }
  finally { bezi = false; }
  cekaji = await U.fronta().catch(() => cekaji); pise() ? (hlava(), kresli()) : render();
}
async function nactiObjekty(id) {
  const ob = await vse(() => sb.from('objekty').select('*').eq('obec_id', id).order('nazev').order('id'));
  if (!citlive()) return ob;
  const [ci, pl] = await Promise.all([vse(() => sb.from('objekty_citlive').select('*').eq('obec_id', id).order('objekt_id')), vse(() => sb.from('plany').select('*').eq('obec_id', id).order('nazev').order('id'))]);
  if (pl.length) { const u = await q(sb.storage.from('plany').createSignedUrls(pl.map(p => p.cesta), 3600)); pl.forEach((p, i) => p.img = u[i]?.signedUrl || ''); }
  return ob.map(o => ({ ...o, c: ci.find(c => c.objekt_id === o.id) || {}, plany: pl.filter(p => p.objekt_id === o.id) }));
}
const pise = () => S.add || S.edit || S.plan || S.ucet || $('panel').contains(document.activeElement) && /INPUT|SELECT/.test(document.activeElement.tagName);
async function zaradit(f) {
  await U.doFronty({ cas: Date.now() + Math.random(), obec: obec.id, uid: user.id, ...f });
  cekaji = await U.fronta(); promitni(); render();
  if (navigator.onLine) await obnov(); toast(cekaji.length ? 'Uloženo v telefonu, odešle se po připojení' : f.druh === 'novy' ? 'Děkujeme, hydrant čeká na ověření hasiči' : 'Zapsáno');
}
const naData = async b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); });
async function stahni(heslo) {
  await navigator.storage?.persist?.().catch(() => 0);
  const m = await fetch(`mapa/${slug()}.pmtiles`, { cache: 'reload' });
  if (m.ok) await U.uloz('mapa:' + slug(), { data: await m.blob(), cas: Date.now() });
  if (heslo) {
    const o = await nactiObjekty(obec.id);
    for (const p of o.flatMap(o => o.plany)) p.img = await naData(await q(sb.storage.from('plany').download(p.cesta)));
    trezor = { ...await U.zamkni(heslo, o), cas: Date.now(), uid: user.id }; await U.uloz('trezor:' + slug(), trezor);
  }
  if (m.ok) await nactiMapu(); toast(m.ok ? 'Staženo, funguje i bez signálu' : 'Data jsou stažená, mapový podklad ale na serveru chybí');
}
const zmensi = (f, max, k) => new Promise((ok, no) => {
  const u = URL.createObjectURL(f), im = new Image(); im.onerror = () => { URL.revokeObjectURL(u); no(chyba('Obrázek nejde načíst, zkuste JPG nebo PNG')); };
  im.onload = () => { const p = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * p); c.height = Math.round(im.height * p);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
    c.toBlob(b => b ? ok({ b, w: c.width, h: c.height }) : no(chyba('Obrázek nejde převést')), 'image/jpeg', k); }; im.src = u; });

/* ---------- obrazovky ---------- */
const chip = w => `<span class="chip ${ST[w.stav][1]}">${ST[w.stav][0]}</span>${w.ceka ? '<br>čeká na odeslání' : w.stav === 'schvaleno' && stare(w) ? '<br>kontrola starší než rok' : ''}`;
const radek = (w, p) => `<li><button data-open="w" data-id="${w.id}"><span class="dot ${ST[w.stav][1]}">${ic(w.typ)}</span><span><b>${esc(w.nazev)}</b><span class="soft">${esc(w.parametry || w.popis)}</span></span><span>${p}</span></button></li>`;
const pole = (id, n, v, o = '') => `<label for="${id}">${n}<input id="${id}" maxlength="${o.includes('DLOUHE') ? 300 : 100}" value="${esc(v)}" ${o.replace('DLOUHE', '')}></label>`;
const dl = r => `<dl>${r.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>`;
const karta = o => `${o.plany ? `<div><h3 style="margin-bottom:8px">Plány budovy</h3>${o.plany.length ? `<div class="plans">${o.plany.map((p, i) => `<button data-plan="${o.id}" data-i="${i}"><img src="${esc(p.img)}" alt="">${esc(p.nazev)}</button>`).join('')}</div>` : '<p class="soft">Zatím žádný plán.</p>'}</div>` : ''}${dl([...ZAKL.map(([k, n]) => [n, esc(o[k] || 'nevyplněno')]), ...(o.c ? CITL.map(([k, n]) => [n, esc(o.c[k] || 'nevyplněno')]) : [])])}`;
const odemykani = () => `<h2>Objekty jsou zamčené</h2><p>Bez signálu je otevřete heslem, které jste zadali při stažení. Uloženo ${kdy(trezor.cas)}.</p><form id="fodem">${pole('o-heslo', 'Heslo k offline datům', '', 'type="password" autocomplete="off" required')}<div><button class="go">Odemknout</button></div></form>`;
const umisti = n => `<h2>${n}</h2><p>Posuňte mapu tak, aby špička značky byla přesně na místě.</p>${S.add.presnost ? `<p><b>GPS přesnost ±${S.add.presnost} m.</b>${S.add.presnost > 15 ? ' To je málo, polohu prosím srovnejte podle mapy.' : ''}</p>` : ''}<div class="row"><button class="go" data-act="tady">Potvrdit polohu</button><button data-act="gps">Moje poloha</button><button data-act="zrus">Zrušit</button></div>`;
const V = {
  z() {
    const tl = `<button data-act="incgps">Hoří tady, kde stojím</button>`;
    if (!S.inc) return `<h2>Kde hoří?</h2><p>Klepněte do mapy, vyberte objekt, nebo použijte svou polohu.</p><div>${tl}</div>`;
    const a = blizko(S.inc), f = a.filter(x => x.w.stav === 'schvaleno'), n = f[0], o = (objekty || []).find(o => o.id === S.inc.obj);
    return `<h2>${o ? esc(o.nazev) : 'Zvolené místo zásahu'}</h2>${n ? `<div class="first"><header><span class="dot">${ic(n.w.typ)}</span><h3>${esc(n.w.nazev)}</h3></header><big>${n.d} <small>m</small></big><div class="facts"><div><span>Hadice, nejméně</span>${Math.max(1, Math.ceil(n.d / 20))} × 20 m</div><div><span>Kontrola</span>${den(n.w.kontrola)}${stare(n.w) ? ', starší než rok' : ''}</div></div><p>${[n.w.parametry, n.w.popis].filter(Boolean).map(esc).join('<br>')}${n.w.urceny ? '' : '<br>Není určený zdroj požární vody'}</p></div>` : '<p class="warn">Žádný zdroj není označený jako funkční.</p>'}`
      + (n ? a.filter(x => x.w.stav !== 'schvaleno' && x.d < n.d).slice(0, 3).map(x => `<p class="warn"><b>Nespoléhat: ${esc(x.w.nazev)}, ${x.d} m.</b> ${ST[x.w.stav][0]}${x.w.popis ? ': ' + esc(x.w.popis) : ''}</p>`).join('') : '')
      + (f.length > 1 ? `<div><h3>Další funkční zdroje</h3><ul class="list">${f.slice(1, 4).map(x => radek(x.w, `<b>${x.d} m</b>`)).join('')}</ul></div>` : '') + (o ? karta(o) : '') + `<div>${tl}</div>`;
  },
  w() {
    if (S.add) return S.add.lat == null ? umisti('Nový hydrant') : `<h2>Nový hydrant</h2><p>Přetažením žluté značky polohu ještě opravíte.</p><p class="warn" id="dup" hidden></p><form id="fw"><label for="w-foto">Fotografie<input id="w-foto" type="file" accept="image/*"></label><div id="prev"></div><p class="soft">Vyfoťte hydrant i okolí, bez lidí a značek aut.</p>${pole('w-nazev', 'Kde to je', '', 'required placeholder="např. vedle zastávky"').replace('"100"', '"60"')}${role ? `<label for="w-typ">Typ<select id="w-typ">${Object.entries(TYPY).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>` : ''}<label for="w-hl">Stav na pohled<select id="w-hl"><option value="nevim">Nevím</option><option value="ok">Vypadá v pořádku</option><option value="zavada">Je poškozený nebo nepřístupný</option></select></label>${pole('w-popis', 'Popis', '', 'DLOUHE')}<div class="row"><button class="go">Odeslat k ověření</button><button type="button" data-act="zrus">Zrušit</button></div></form>`;
    const w = S.sel?.k === 'w' && voda.find(w => w.id === S.sel.id);
    if (w) {
      const nw = w.stav === 'neovereno';
      return `<div><button data-act="zpet">Všechny zdroje</button></div><h2>${esc(w.nazev)}</h2>${nw ? `<p class="wait"><b>Neověřeno.</b> ${schvaluje() ? 'Zkontrolujte ho na místě a rozhodněte.' : 'Čeká na ověření hasiči.'}</p>` : ''}<div id="foto"></div>`
        + dl([['Stav', chip(w)], ['Typ', TYPY[w.typ]], ['Parametry', esc(w.parametry || 'nevyplněno')], ['Popis', esc(w.popis || 'žádný')], ['Požární zdroj', w.urceny ? 'určený' : 'neurčený nebo neověřený'], ['Poslední kontrola', den(w.kontrola)], ['Přidal', (w.od_obcana ? 'občan' : 'obec nebo hasiči') + ', ' + den(w.vytvoreno)], ...(nw ? [['Hlášený stav', HL[w.hlaseno]]] : []), ['Souřadnice', w.lat.toFixed(6) + ', ' + w.lng.toFixed(6)]])
        + (schvaluje() && !w.ceka ? `<form id="fk"><h3>${nw ? 'Ověření' : 'Zapsat kontrolu'}</h3>${pole('k-par', 'Parametry', w.parametry, 'placeholder="např. nadzemní, DN 100"')}<label for="k-urc">Určený zdroj požární vody<select id="k-urc"><option value="">Ne nebo nevím</option><option value="1" ${w.urceny ? 'selected' : ''}>Ano</option></select></label>${pole('k-popis', 'Popis nebo závada', w.popis, 'DLOUHE')}<label for="k-ok" style="display:flex;gap:10px;align-items:center"><input id="k-ok" type="checkbox" required style="width:24px;min-height:24px;margin:0;flex:none"> Kontroloval jsem ho osobně na místě</label><div class="row"><button class="go" value="schvaleno">Je funkční</button><button value="zavada">Má závadu</button></div></form><div><button data-act="smazw">${nw ? 'Zamítnout' : 'Smazat zdroj'}</button></div>` : '');
    }
    const c = s => voda.filter(w => w.stav === s).length, F = { all: () => 1, bad: w => w.stav === 'zavada', new: w => w.stav === 'neovereno', old: stare }, l = voda.filter(F[S.filter]), ce = voda.filter(w => w.stav === 'neovereno');
    return (role ? '<h2>Vodní zdroje</h2>' : '<h2>Víte o hydrantu, který tu chybí?</h2><p>Přidejte ho s fotkou. Hasiči ho ověří a na mapě zezelená.</p>')
      + `<div class="row"><button class="go" data-act="pridat">${ic('plus')}Přidat hydrant</button>${role ? `<button data-act="csv">${ic('copy')}Stáhnout tabulku</button>` : ''}</div>`
      + (role ? `<div class="nums"><div><b>${c('schvaleno')}</b>schváleno</div><div class="r"><b>${c('zavada')}</b>se závadou</div><div><b>${ce.length}</b>neověřeno</div></div>` : '')
      + (schvaluje() && ce.length ? `<div class="wait"><h3>Čeká na ověření: ${ce.length}</h3><ul class="list">${ce.slice(0, 5).map(w => radek(w, w.od_obcana ? 'od občana' : 'od obce nebo hasičů')).join('')}</ul></div>` : '')
      + `<label for="filter">Zobrazit<select id="filter">${[['all', 'Všechny zdroje'], ['bad', 'Závady k opravě'], ['new', 'Neověřené'], ['old', 'Kontrola starší než rok']].map(([k, v]) => `<option value="${k}" ${S.filter === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>` + (l.length ? `<ul class="list">${l.slice(0, 200).map(w => radek(w, chip(w))).join('')}</ul>${l.length > 200 ? '<p class="soft">Ukazuji prvních 200, ostatní najdete na mapě.</p>' : ''}` : '<p>Tady zatím nic není.</p>');
  },
  o() {
    if (!objekty) return trezor ? odemykani() : '<h2>Objekty</h2><p>Bez signálu jsou dostupné jen po předchozím stažení. Stáhnete je v účtu vpravo nahoře.</p>';
    if (S.add && S.add.lat == null) return umisti('Nový objekt');
    const o = S.sel?.k === 'o' && objekty.find(o => o.id === S.sel.id);
    if (S.add || o && S.edit) { const v = S.add ? {} : o; return `<h2>${S.add ? 'Nový objekt' : 'Upravit kartu'}</h2><form id="fo">${pole('o-nazev', 'Název', v.nazev, 'required').replace('"100"', '"60"')}${[...ZAKL.map(([k, n]) => pole('o-' + k, n, v[k], 'DLOUHE')), ...CITL.map(([k, n]) => pole('c-' + k, n, v.c?.[k], 'DLOUHE'))].join('')}<div class="row"><button class="go">Uložit kartu</button><button type="button" data-act="zrus">Zrušit</button></div></form>`; }
    const upr = role === 'velitel' && online;
    if (o) return `<div><button data-act="zpet">Všechny objekty</button></div><h2>${esc(o.nazev)}</h2>${karta(o)}<div class="row"><button class="go" data-act="incobj">Zásah v tomto objektu</button>${upr ? '<button data-act="uprav">Upravit</button><button data-act="smazo">Smazat</button>' : ''}</div>${upr ? `<form id="fp"><h3>Přidat plán patra</h3>${pole('p-nazev', 'Patro', '', 'required placeholder="např. 1. patro"').replace('"100"', '"40"')}<label for="p-soubor">Fotka nebo obrázek plánu<input id="p-soubor" type="file" accept="image/*" required></label><div><button class="go">${ic('plus')}Nahrát plán</button></div></form>` : ''}`;
    return `<h2>Rizikové objekty</h2>${objekty.length ? `<ul class="list">${objekty.map(o => `<li><button data-open="o" data-id="${o.id}"><span class="dot ob">${ic('house')}</span><span><b>${esc(o.nazev)}</b><span class="soft">${esc(o.rizika || 'rizika nevyplněna')}</span></span><span>${o.plany?.length ? `<span class="chip">Plány: ${o.plany.length}</span>` : ''}</span></button></li>`).join('')}</ul>` : '<p>Zatím žádný objekt.</p>'}${upr ? `<div><button class="go" data-act="pridat">${ic('plus')}Přidat objekt</button></div>` : ''}`;
  },
  ucet() {
    const z = '<div><button data-act="zavri">Zpět na mapu</button></div>';
    const off = `<form id="foff"><h3>Offline režim</h3><p>${stazena ? 'Mapa je v telefonu, stažená ' + kdy(stazena) + '.' : 'Mapa zatím v telefonu není.'}${citlive() ? trezor ? ` Objekty a plány jsou stažené ${kdy(trezor.cas)}.` : ' Objekty a plány zatím stažené nejsou.' : ''}</p>${citlive() ? pole('f-heslo', 'Heslo k offline objektům a plánům, aspoň 10 znaků', '', 'type="password" minlength="10" autocomplete="new-password" required') + pole('f-heslo2', 'Heslo znovu', '', 'type="password" autocomplete="new-password" required') + '<p class="soft">Heslo si zapamatujte, obnovit nejde. Bez něj data v telefonu nikdo nepřečte. Po změně plánů stáhněte data znovu.</p>' : ''}<div><button class="go">Stáhnout do telefonu</button></div></form>`;
    if (!user) return z + (S.mail ? `<h2>Zadejte kód</h2><p>Poslali jsme ho na ${esc(S.mail)}.</p><form id="fkod">${pole('l-kod', 'Kód z e-mailu', '', 'inputmode="numeric" autocomplete="one-time-code" required')}<div class="row"><button class="go">Přihlásit</button><button type="button" data-act="jiny">Jiný e-mail</button></div></form>` : `<h2>Přihlášení</h2><p>Heslo nepotřebujete, na e-mail vám přijde kód. E-mail slouží jen k přihlášení a proti falešným hlášením, na mapě se neukazuje.</p><form id="fmail">${pole('l-mail', 'E-mail', '', 'type="email" autocomplete="email" required')}<div><button class="go">Poslat kód</button></div></form>`) + off;
    return z + `<h2>${esc(user.email)}</h2><p>${role ? ROLE[role] + ', ' + esc(obec?.nazev) : 'Občan'}</p>` + off
      + (role === 'velitel' && online ? `<form id="fclen"><h3>Lidé s přístupem</h3><ul class="list">${(clenove || []).map(c => `<li style="display:flex;gap:8px;align-items:center;padding:10px 0"><span style="flex:1"><b>${esc(c.email)}</b><span class="soft">${ROLE[c.role]}${c.ceka ? ', čeká na první přihlášení' : ''}</span></span>${c.email === user.email ? '' : `<button type="button" data-odeber="${esc(c.email)}">Odebrat</button>`}</li>`).join('')}</ul>${pole('m-mail', 'E-mail', '', 'type="email" required')}<label for="m-role">Oprávnění<select id="m-role">${['hasic', 'schvalovatel', 'velitel', 'urednik'].map(r => `<option value="${r}">${ROLE[r]}</option>`).join('')}</select></label><div><button class="go">Přidat nebo změnit</button></div></form>` : '')
      + '<div><button data-act="odhlas">Odhlásit</button></div>';
  }
};
function hlava() {
  $('titul').textContent = 'Požární mapa' + (obec ? ' ' + obec.nazev : ''); document.title = $('titul').textContent;
  $('stav').textContent = !sb ? 'Aplikace není nastavená' : (cekaji.length ? `Čeká na odeslání: ${cekaji.length} · ` : '') + (online ? 'Aktualizováno ' + kdy(cas) : cas ? 'Bez spojení, data z ' + kdy(cas) : 'Zatím žádná data');
  $('ucet').textContent = user ? 'Účet' : 'Přihlásit';
}
let posl = '';
function render() {
  if (!role) S.tab = S.tab === 'o' ? 'w' : S.tab;
  document.querySelectorAll('nav button').forEach(b => { const t = b.dataset.tab, c = schvaluje() && t === 'w' ? voda.filter(w => w.stav === 'neovereno').length : 0; b.hidden = !role && t !== 'w';
    b.innerHTML = ic({ z: 'fire', w: 'drop', o: 'house' }[t]) + { z: 'Zásah', w: 'Voda', o: 'Objekty' }[t] + (c ? `<em aria-label="čeká na ověření">${c}</em>` : ''); b.setAttribute('aria-pressed', t === S.tab && !S.ucet); });
  if (!role && S.tab === 'z') S.tab = 'w';
  hlava(); $('kob').hidden = !role;
  const u = S.add && S.add.lat == null;
  $('hint').textContent = u ? 'Najeďte značkou na místo' : { z: 'Klepněte do mapy, kde hoří', w: 'Klepněte na zdroj', o: 'Klepněte na objekt' }[S.tab];
  $('panel').innerHTML = !sb ? '<h2>Chybí nastavení</h2><p>Vyplňte soubor config.js podle návodu.</p>' : S.ucet ? V.ucet() : V[S.tab]();
  $('cross').toggleAttribute('hidden', !u); $('sheet').dataset.s = u ? 'auto' : S.sheet;
  const k = [S.tab, S.sel?.id, !!S.add, S.edit, S.ucet, !!S.mail].join(); if (k !== posl) { posl = k; $('body').scrollTop = 0; }
  kresli(); duplicita(); fotka(); plan();
}
function duplicita() { const e = $('dup'); if (!e || S.add?.lat == null) return; const n = blizko(S.add)[0]; e.hidden = !(n && n.d <= 40); if (n) e.textContent = `Jen ${n.d} m odtud už je „${n.w.nazev}“. Není to tentýž?`; }
let fotoUrl = {};
async function fotka() {
  const w = S.sel?.k === 'w' && voda.find(w => w.id === S.sel.id), e = $('foto'); if (!e || !w?.foto) return;
  const ce = cekaji.find(f => f.data?.foto === w.foto); let u = fotoUrl[w.foto];
  if (!u) { try { u = ce?.foto ? URL.createObjectURL(ce.foto) : (await q(sb.storage.from('fotky').createSignedUrl(w.foto, 3600))).signedUrl; } catch { return; } fotoUrl[w.foto] = u; setTimeout(() => delete fotoUrl[w.foto], 3e6); }
  if (e.isConnected) { const i = new Image(); i.className = 'photo'; i.alt = 'Fotografie hydrantu'; i.src = u; e.replaceChildren(i); }
}

/* ---------- plán budovy ---------- */
let pm = null, pl = null, pk = '';
function plan() {
  const P = S.plan, o = P && (objekty || []).find(o => o.id === P.o), p = o?.plany?.[P.i];
  $('plan').hidden = !p; if (!p) { S.plan = null; pk = ''; return; }
  $('pname').textContent = o.nazev; $('ptabs').innerHTML = o.plany.map((x, i) => `<button data-i="${i}" aria-pressed="${i === P.i}">${esc(x.nazev)}</button>`).join('');
  const zn = p.znacky.filter(a => MK[a.t]), m = P.sel != null && zn[P.sel], upr = role === 'velitel' && online;
  $('ptools').innerHTML = m ? `<b>${MK[m.t][0]}</b>${upr ? '<button data-p="delm">Smazat značku</button>' : ''}<button data-p="esc">Zpět</button>` : P.add ? `<b>Klepněte do plánu: ${MK[P.add][0]}</b><button data-p="esc">Zrušit</button>` : P.pick ? Object.entries(MK).map(([k, v]) => `<button data-t="${k}">${ic(v[1])}${v[0]}</button>`).join('') + '<button data-p="esc">Zrušit</button>' : upr ? `<button class="go" data-p="pick">${ic('plus')}Přidat značku</button><button data-p="delp">Smazat plán</button>` : 'Klepnutím na značku zjistíte, co znamená.';
  if (!pm) {
    pm = L.map('pmap', { crs: L.CRS.Simple, zoomControl: false, attributionControl: false, minZoom: -4, maxZoom: 3, zoomSnap: .25 }); L.control.zoom({ position: 'topright', zoomInTitle: 'Přiblížit', zoomOutTitle: 'Oddálit' }).addTo(pm);
    pm.on('click', e => { const P = S.plan, c = P && objekty.find(o => o.id === P.o)?.plany[P.i]; if (!c) return; const x = e.latlng.lng / c.sirka, y = 1 - e.latlng.lat / c.vyska;
      if (P.add && x >= 0 && x <= 1 && y >= 0 && y <= 1) { const t = P.add; P.add = P.pick = null; znacky(c, [...c.znacky, { t, x, y }]); } else if (P.sel != null) { P.sel = null; plan(); } });
  }
  const b = [[0, 0], [p.vyska, p.sirka]]; pm.invalidateSize();
  if (p.id !== pk) { pk = p.id; pm.eachLayer(l => l.remove()); L.imageOverlay(p.img, b).addTo(pm); pl = L.layerGroup().addTo(pm); pm.fitBounds(b, { padding: [14, 14], animate: false }); }
  pl.clearLayers(); zn.forEach((a, i) => L.marker([(1 - a.y) * p.vyska, a.x * p.sirka], { title: MK[a.t][0], icon: L.divIcon({ className: 'pin', iconSize: [44, 44], html: `<i class="m${i === P.sel ? ' sel' : ''}" style="background:${MK[a.t][2]};color:${/gas|risk/.test(a.t) ? '#1b1715' : '#fff'}">${ic(MK[a.t][1])}</i>` }) }).on('click', () => { if (S.plan.add) return; S.plan.sel = i; plan(); }).addTo(pl));
}
const akce = async (f, h) => { try { await f(); if (h) toast(h); } catch (e) { toast(jeSit(e) ? 'Bez signálu to teď nejde' : e.message); } };
const znacky = (p, z) => akce(async () => { const d = await q(sb.from('plany').update({ znacky: z }).eq('id', p.id).select('id')); if (!d.length) throw chyba('Nemáte oprávnění'); p.znacky = z; plan(); });
$('pclose').onclick = () => { S.plan = null; plan(); };
addEventListener('keydown', e => { if (e.key === 'Escape' && S.plan) { S.plan = null; plan(); } });
$('ptabs').onclick = e => { const b = e.target.closest('button'); if (b) { S.plan = { o: S.plan.o, i: +b.dataset.i }; plan(); } };
$('ptools').onclick = e => { const b = e.target.closest('button'); if (!b) return; const P = S.plan, o = objekty.find(o => o.id === P.o), p = o.plany[P.i], a = b.dataset.p;
  if (b.dataset.t) P.add = b.dataset.t; else if (a === 'pick') P.pick = true; else if (a === 'esc') P.add = P.sel = P.pick = null;
  else if (a === 'delm') { const m = p.znacky.filter(a => MK[a.t])[P.sel]; P.sel = null; return znacky(p, p.znacky.filter(x => x !== m)); }
  else if (a === 'delp') { if (!confirm(`Smazat plán „${p.nazev}“? Nejde to vrátit.`)) return; return akce(async () => { await q(sb.from('plany').delete().eq('id', p.id)); await sb.storage.from('plany').remove([p.cesta]); o.plany.splice(P.i, 1); S.plan = null; render(); }, 'Plán smazán'); }
  plan(); };

/* ---------- ovládání ---------- */
function vyber(k, id) {
  S.add = null; S.edit = S.ucet = false;
  if (S.tab === 'z' && k === 'o') { const o = objekty.find(o => o.id === id); S.inc = { lat: o.lat, lng: o.lng, obj: id }; S.sel = null; } else { S.tab = k; S.sel = { k, id }; }
  if (S.sheet === 'min') S.sheet = 'half'; render(); ukaz();
}
map.on('click', e => { if (S.add || S.ucet || S.tab !== 'z') return; S.inc = { lat: e.latlng.lat, lng: e.latlng.lng }; S.sel = null; render(); ukaz(); });
{ let y = 0; const g = $('grab'), o = ['min', 'half', 'full']; g.onpointerdown = e => { y = e.clientY; g.setPointerCapture(e.pointerId); };
  g.onpointerup = e => { const d = e.clientY - y; if (Math.abs(d) > 20) { S.sheet = o[Math.max(0, Math.min(2, o.indexOf(S.sheet) + (d < 0 ? 1 : -1)))]; $('sheet').dataset.s = S.sheet; } };
  g.onclick = e => { if (e.detail && Math.abs(e.clientY - y) > 20) return; S.sheet = S.sheet === 'half' ? 'full' : 'half'; $('sheet').dataset.s = S.sheet; }; }
document.querySelector('nav').onclick = e => { const b = e.target.closest('button'); if (!b) return; S.tab = b.dataset.tab; S.sel = S.add = null; S.edit = S.ucet = false; if (S.sheet === 'min') S.sheet = 'half'; render(); ukaz(); };
const ucet = () => { S.ucet = true; S.sel = S.add = null; S.edit = false; S.sheet = 'full'; render(); if (role === 'velitel' && online) nactiCleny(); };
$('ucet').onclick = ucet;
const nactiCleny = () => akce(async () => { clenove = await q(sb.rpc('seznam_clenu', { p_obec: obec.id })); if (S.ucet) render(); });
const A = {
  pridat() { if (!user) { toast('Nejdřív se prosím přihlaste e-mailem'); return ucet(); } S.add = {}; S.sel = null; },
  zrus() { S.add = null; S.edit = false; }, zpet() { S.sel = null; }, uprav() { S.edit = true; }, zavri() { S.ucet = false; S.sheet = 'half'; }, jiny() { S.mail = null; },
  tady() { const c = map.getCenter(), g = S.add.gps, p = g && L.latLng(g.lat, g.lng).distanceTo(c) < 1 ? g.presnost : null; S.add = { lat: c.lat, lng: c.lng, presnost: p }; S.sheet = 'half'; },
  async gps() { const a = S.add; try { const p = await poloha(); if (S.add !== a) return; a.gps = p; a.presnost = p.presnost; map.setView([p.lat, p.lng], 18, { animate: false }); } catch (e) { toast(e.message); } },
  async incgps() { try { const p = await poloha(); S.inc = p; S.sel = null; render(); ukaz(); } catch (e) { toast(e.message); } },
  incobj() { const o = objekty.find(o => o.id === S.sel.id); S.tab = 'z'; S.inc = { lat: o.lat, lng: o.lng, obj: o.id }; S.sel = null; setTimeout(ukaz); },
  smazw() { const w = voda.find(w => w.id === S.sel.id); if (!confirm(`Smazat „${w.nazev}“? Nejde to vrátit.`)) return;
    akce(async () => { if (!(await q(sb.from('voda').delete().eq('id', w.id).select('id'))).length) throw chyba('Nepodařilo se smazat'); if (w.foto) await sb.storage.from('fotky').remove([w.foto]); S.sel = null; await obnov(); render(); }, 'Smazáno'); },
  smazo() { const o = objekty.find(o => o.id === S.sel.id); if (!confirm(`Smazat objekt „${o.nazev}“ i s plány? Nejde to vrátit.`)) return;
    akce(async () => { await q(sb.from('objekty').delete().eq('id', o.id)); if (o.plany?.length) await sb.storage.from('plany').remove(o.plany.map(p => p.cesta)); S.sel = null; await obnov(); render(); }, 'Smazáno'); },
  async odhlas() { if (cekaji.length && !confirm('V telefonu jsou neodeslané změny. Odešlou se až po dalším přihlášení tímto účtem. Odhlásit?')) return;
    await sb.auth.signOut({ scope: 'local' }); await U.smaz('trezor:' + slug()); const c = await U.cti('obec:' + slug()); if (c) await U.uloz('obec:' + slug(), { ...c, role: null }); trezor = objekty = role = user = clenove = null; S.ucet = false; S.tab = 'w'; S.sheet = 'half'; render(); },
  csv() { const c = s => { s = String(s ?? '').replace(/^[=+@\t\r-]/, "'$&"); return '"' + s.replace(/"/g, '""') + '"'; };
    const t = '\ufeff' + [['Název', 'Typ', 'Parametry', 'Šířka', 'Délka', 'Stav', 'Určený zdroj', 'Poslední kontrola', 'Popis', 'Přidal občan'], ...voda.map(w => [w.nazev, TYPY[w.typ], w.parametry, w.lat.toFixed(6).replace('.', ','), w.lng.toFixed(6).replace('.', ','), ST[w.stav][0], w.urceny ? 'ano' : 'ne', den(w.kontrola), w.popis, w.od_obcana ? 'ano' : 'ne'])].map(r => r.map(c).join(';')).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'text/csv' })); a.download = `voda-${slug()}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
};
$('panel').onclick = async e => { const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.plan) { S.plan = { o: b.dataset.plan, i: +b.dataset.i }; return plan(); }
  if (b.dataset.open) return vyber(b.dataset.open, b.dataset.id);
  if (b.dataset.odeber) { if (confirm(`Odebrat přístup: ${b.dataset.odeber}?`)) await akce(() => q(sb.rpc('nastav_clena', { p_obec: obec.id, p_email: b.dataset.odeber, p_role: null })), 'Přístup odebrán'); return nactiCleny(); }
  const f = A[b.dataset.act]; if (f) { await f(); render(); } };
$('panel').onchange = async e => {
  if (e.target.id === 'filter') { S.filter = e.target.value; render(); }
  if (e.target.id === 'w-foto' && e.target.files[0]) { const a = S.add; try { const r = await zmensi(e.target.files[0], 1280, .78); a.foto = r.b; const i = new Image(); i.className = 'photo'; i.alt = 'Náhled'; i.src = URL.createObjectURL(r.b); $('prev')?.replaceChildren(i); } catch (x) { toast(x.message); } }
};
const v = i => $(i).value.trim();
const F = {
  async fmail() { const m = v('l-mail'); await q(sb.auth.signInWithOtp({ email: m })); S.mail = m; render(); },
  async fkod() { const d = await q(sb.auth.verifyOtp({ email: S.mail, token: v('l-kod').replace(/\s/g, ''), type: 'email' })); user = d.user; S.mail = null; S.ucet = false; S.sheet = 'half'; await obnov(); render(); toast(role ? 'Přihlášeno: ' + ROLE[role] : 'Přihlášeno'); },
  async fodem() { try { objekty = await U.odemkni($('o-heslo').value, trezor); } catch { throw chyba('Heslo nesouhlasí'); } render(); },
  async foff() { const h = citlive() ? $('f-heslo').value : null; if (h !== null && h !== $('f-heslo2').value) throw chyba('Hesla se neshodují'); toast('Stahuji…'); await stahni(h); render(); },
  async fclen() { await q(sb.rpc('nastav_clena', { p_obec: obec.id, p_email: v('m-mail'), p_role: v('m-role') })); toast('Uloženo'); await nactiCleny(); },
  async fw() { const id = crypto.randomUUID(), a = S.add, d = { id, obec_id: obec.id, typ: $('w-typ') ? v('w-typ') : 'H', nazev: v('w-nazev'), lat: a.lat, lng: a.lng, presnost: a.presnost ?? null, popis: v('w-popis'), hlaseno: v('w-hl'), foto: a.foto ? `${obec.id}/${user.id}/${id}.jpg` : null }; S.add = null; S.sel = { k: 'w', id }; await zaradit({ druh: 'novy', data: d, foto: a.foto || null }); },
  async fk(b) { const w = voda.find(w => w.id === S.sel.id); await zaradit({ druh: 'kontrola', id: w.id, zmeneno: w.zmeneno, data: { stav: b.value, parametry: v('k-par'), popis: v('k-popis'), urceny: !!v('k-urc'), kontrola: new Date().toISOString() } }); render(); },
  async fo() { const n = !!S.add, id = n ? crypto.randomUUID() : S.sel.id, z = { nazev: v('o-nazev') }, c = { objekt_id: id, obec_id: obec.id }; ZAKL.forEach(([k]) => z[k] = v('o-' + k)); CITL.forEach(([k]) => c[k] = v('c-' + k));
    await q(n ? sb.from('objekty').insert({ ...z, id, obec_id: obec.id, lat: S.add.lat, lng: S.add.lng }) : sb.from('objekty').update({ ...z, zmeneno: new Date().toISOString() }).eq('id', id)); await q(sb.from('objekty_citlive').upsert(c)); S.add = null; S.edit = false; S.sel = { k: 'o', id }; await obnov(); render(); toast('Karta uložena'); },
  async fp() { const o = S.sel.id, n = v('p-nazev'), r = await zmensi($('p-soubor').files[0], 2400, .85), c = `${obec.id}/${o}/${crypto.randomUUID()}.jpg`; await q(sb.storage.from('plany').upload(c, r.b, { contentType: 'image/jpeg' })); await q(sb.from('plany').insert({ objekt_id: o, obec_id: obec.id, nazev: n, cesta: c, sirka: r.w, vyska: r.h })); await obnov(); render(); toast('Plán nahrán, doplňte značky'); }
};
$('panel').onsubmit = async e => { e.preventDefault(); const f = F[e.target.id], b = e.submitter; if (!f || b?.disabled) return; if (b) b.disabled = true;
  try { await f(b); } catch (x) { toast(jeSit(x) ? 'Bez signálu to teď nejde' : /expired|invalid/i.test(x.message) && e.target.id === 'fkod' ? 'Kód nesouhlasí nebo vypršel' : x.message || 'Něco se nepovedlo'); } finally { if (b) b.disabled = false; } };

/* ---------- start ---------- */
new ResizeObserver(() => map.invalidateSize()).observe($('map'));
addEventListener('online', () => obnov()); addEventListener('offline', () => { online = false; hlava(); });
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && obnov());
setInterval(() => document.visibilityState === 'visible' && navigator.onLine && obnov(), 60000);
addEventListener('hashchange', () => location.reload());
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => 0);
await zCache(); if (obec) map.setView([obec.lat, obec.lng], obec.zoom);
if (sb) { try { user = JSON.parse(localStorage.getItem('pm-user') || 'null'); } catch { /* nic */ }
  sb.auth.onAuthStateChange((_, s) => { if (s) { user = s.user; localStorage.setItem('pm-user', JSON.stringify({ id: user.id, email: user.email })); } else if (_ === 'SIGNED_OUT') { user = null; localStorage.removeItem('pm-user'); } hlava(); }); }
far(); render(); await nactiMapu(); await obnov();
