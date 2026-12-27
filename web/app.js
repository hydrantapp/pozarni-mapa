import { URL_DB, KLIC, OBEC } from './config.js';
import { ic, IC, MK } from './ikony.js';
import * as U from './uloziste.js';
import { trasy } from './trasa.js';
import { kroky } from './navod.js';
import * as K from './kalendar.js';
import { vyfot } from './kamera.js';

const $ = i => document.getElementById(i);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const TYPY = { H: 'Hydrant', N: 'Požární nádrž', R: 'Rybník' };
const ST = { schvaleno: ['Schváleno', 'ok'], zavada: ['Závada', 'bad'], neovereno: ['Neověřeno', 'new'] };
const HL = { ok: 'vypadá v pořádku', zavada: 'je poškozený nebo nepřístupný', nevim: 'neví' };
const ROLE = { velitel: 'Velitel', schvalovatel: 'Hasič, může schvalovat', hasic: 'Hasič, jen čte', starosta: 'Starosta', urednik: 'Úředník obce' };
const ROLEP = { velitel: 'vše: objekty, plány, schvalování i lidi', schvalovatel: 'čte vše, ověřuje hydranty', hasic: 'čte vše včetně plánů', starosta: 'vidí vodu a základ objektů, bez klíčů a plánů', urednik: 'vidí vodu a základ objektů, bez klíčů a plánů' };
const ZAKL = [['prijezd', 'Příjezd'], ['osoby', 'Osoby'], ['rizika', 'Rizika']];
const CITL = [['plyn', 'Uzávěr plynu'], ['voda', 'Uzávěr vody'], ['elektrina', 'Vypnutí elektřiny'], ['klice', 'Klíče'], ['kontakt', 'Kontakt']];
const SL = 'id,obec_id,typ,nazev,lat,lng,presnost,parametry,popis,hlaseno,stav,urceny,kontrola,foto,od_obcana,vytvoreno,zmeneno';
const sb = URL_DB && KLIC ? supabase.createClient(URL_DB, KLIC) : null;

let obec = null, voda = [], objekty = null, role = null, user = null, cas = 0, online = false, cekaji = [], trezor = null, clenove = null, spravce = false, obce = [], zdroj = null, rozepsano = false, N = null, kal = null, cizi = [], sdileni = [], trezorS = [];
const S = { tab: 'w', sheet: 'half', inc: null, sel: null, add: null, edit: false, filter: 'all', ucet: false, plan: null, clen: null, hledani: null, obecU: null, sdil: null, den: null, mesic: null, tyden: false, vice: false, cast: null };
const slug = () => /^#[a-z0-9-]{2,40}$/.test(location.hash) ? location.hash.slice(1) : OBEC;
const muze = (...r) => r.includes(role), schvaluje = () => muze('velitel', 'schvalovatel'), citlive = () => muze('velitel', 'schvalovatel', 'hasic');
const den = t => t ? new Date(t).toLocaleDateString('cs-CZ') : 'nikdy';
const kdy = t => { const d = new Date(t), h = d.toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' }); return d.toDateString() === new Date().toDateString() ? 'dnes ' + h : den(t) + ' ' + h; };
const stare = w => w.kontrola && Date.now() - new Date(w.kontrola) > 365 * 864e5;
const chyba = m => Object.assign(Error(m), { vlastni: true });
const jmenoO = id => obce.find(o => o.id === id)?.nazev || 'jiná obec', najdiW = id => voda.find(w => w.id === id) || cizi.find(w => w.id === id), nw = w => w.nazev + (w.cizi ? ` (${w.cizi})` : '');
const jeSit = e => !e?.vlastni && (!navigator.onLine || e instanceof TypeError || /fetch|network|load failed/i.test(e?.message || ''));
let tm; const toast = m => { $('toast').firstElementChild.textContent = m; $('toast').hidden = false; clearTimeout(tm); tm = setTimeout(() => $('toast').hidden = true, 6000); };
const q = async p => { const { data, error } = await p; if (error) throw error; return data; };
const vse = async f => { const r = []; for (let i = 0; ; i += 1000) { const d = await q(f().range(i, i + 999)); r.push(...d); if (d.length < 1000) return r; } };

/* ---------- mapa ---------- */
const map = L.map('map', { zoomControl: false, minZoom: 8, maxZoom: 19 }).setView([49.4662, 18.0925], 14);
L.control.zoom({ position: 'topright', zoomInTitle: 'Přiblížit', zoomOutTitle: 'Oddálit' }).addTo(map);
L.control.scale({ imperial: false }).addTo(map); map.attributionControl.setPrefix(false);
const OSM = '© <a href="https://www.openstreetmap.org/copyright">přispěvatelé OpenStreetMap</a>';
IC.lide = 'M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7ZM2.500 20c0-4 3-6 6.500-6s6.500 2 6.500 6M16 4.500a3.500 3.500 0 0 1 0 6.500M18 14.500c2 .8 3.500 2.500 3.500 5.500'; IC.kal = 'M4 6h16v14H4ZM4 10h16M8 3v4M16 3v4M8 14h3M13 14h3M8 17h3'; IC.foto = 'M4 8h4l1.500-3h5L16 8h4v12H4ZM12 17a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7Z'; IC.navi = 'M12 3 4 20l8-4 8 4Z';
let podklad = null, stazena = null;
async function nactiMapu() {
  const s = slug(), blob = await U.cti('mapa:' + s).catch(() => 0), adr = `mapa/${s}.pmtiles`;
  stazena = blob?.cas || null;
  zdroj = blob ? new pmtiles.PMTiles(new pmtiles.FileSource(new File([blob.data], s + '.pmtiles'))) : null;
  if (!zdroj && navigator.onLine) { try { if ((await fetch(adr, { method: 'HEAD' })).ok) zdroj = new pmtiles.PMTiles(new URL(adr, location.href).href); } catch { /* bez vlastní mapy */ } }
  podklad?.remove();
  podklad = zdroj ? protomapsL.leafletLayer({ url: zdroj, flavor: 'light', lang: 'cs', maxDataZoom: 15, attribution: OSM + ' · Protomaps' })
    : L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: OSM });
  podklad.addTo(map); trasa = { klic: '' };
}
const vrstva = L.layerGroup().addTo(map), moje = L.layerGroup().addTo(map);
const far = () => $('map').classList.toggle('far', map.getZoom() < 16); map.on('zoomend', far);
const pin = (p, cls, txt, o = {}) => L.marker([p.lat, p.lng], { title: o.title || '', keyboard: !o.quiet, interactive: !o.quiet, zIndexOffset: o.z || 0, draggable: !!o.drag,
  icon: L.divIcon({ className: 'pin', iconSize: [44, 44], html: `<i class="${cls}"${o.t ? ` data-t="${o.t}"` : ''}>${txt}</i>${o.sub ? `<b>${esc(o.sub)}</b>` : ''}` }) }).addTo(vrstva);
const metru = (a, b) => Math.round(L.latLng(a.lat, a.lng).distanceTo([b.lat, b.lng]) / 5) * 5;
const blizko = p => [...voda, ...cizi].map(w => ({ w, d: metru(w, p) })).sort((a, b) => a.d - b.d);
/* trasa po cestách: nejdřív se seřadí nejbližší vzdušnou čarou, pak se dopočítá skutečná vzdálenost */
// zdroj bez nalezené cesty se neodsune na konec, jen se počítá s obvyklou zajížďkou
const odhad = x => x.cara || trasa.stav !== 'hotovo' ? x.d : x.d * 1.4;
let trasa = { klic: '' };
function poCeste() {
  const a = blizko(S.inc).filter(x => x.w.stav === 'schvaleno').map(x => ({ ...x, vzd: x.d }));
  const klic = S.inc.lat + ',' + S.inc.lng + '|' + a.map(x => x.w.id + x.w.lat + x.w.lng).join();
  if (trasa.klic !== klic) {
    trasa = { klic, stav: zdroj && a.length ? 'pocita' : 'neni', m: {} }; const t = trasa, k = a.filter(x => x.d < 5000).slice(0, 12);
    if (t.stav === 'pocita') (async () => {
      const src = new protomapsL.PmtilesSource(zdroj, false); let v = null;
      for (let n = k.length; n && !v; n = n > 3 ? 3 : n - 1) v = await trasy((c, e) => src.get(c, e), S.inc, k.slice(0, n).map(x => x.w));
      (v || []).forEach((x, i) => { if (x) t.m[k[i].w.id] = x; }); t.stav = v?.some(Boolean) ? 'hotovo' : 'neni';
    })().catch(() => t.stav = 'neni').then(() => { if (trasa === t && S.tab === 'z' && S.inc) { render(); ukaz(); } });
  }
  return a.map(x => { const c = trasa.m[x.w.id]; return c ? { ...x, d: Math.max(5, Math.round(Math.max(c.d, x.vzd) / 5) * 5), cara: c.cara } : x; }).sort((x, y) => odhad(x) - odhad(y));
}
const navi = (p, t) => `<a class="tl" href="https://www.google.com/maps/dir/?api=1&destination=${p.lat.toFixed(6)},${p.lng.toFixed(6)}&travelmode=driving" target="_blank" rel="noopener">${ic('navi')}${t}</a>`;
const jeSel = (k, i) => S.sel?.k === k && S.sel.id === i.id ? ' sel' : '';
let kSig = '';
function kresli() {
  const n = S.tab === 'z' && S.inc ? poCeste()[0] : null;
  const sig = JSON.stringify([S.tab, S.inc, S.sel, S.add?.lat, S.add?.lng, trasa.klic, trasa.stav, (objekty || []).map(o => [o.id, o.lat, o.lng, o.nazev]), [...voda, ...cizi].map(w => [w.id, w.lat, w.lng, w.stav, w.nazev, w.typ])]);
  if (sig === kSig) return; kSig = sig; // zbytečné překreslování zdržovalo telefon
  vrstva.clearLayers();
  if (S.tab === 'z' && S.inc) {
    if (n) { const c = n.cara, a = [S.inc.lat, S.inc.lng], b = [n.w.lat, n.w.lng], l = c ? [a, ...c, b] : [a, b];
      for (const [barva, w] of [['#1b1715', 9], ['#ffd800', 5]]) L.polyline(l, { color: barva, weight: w, interactive: false, dashArray: c ? null : '10 10' }).addTo(vrstva); }
    pin(S.inc, 'fire', '', { quiet: 1, z: -500 });
  }
  (objekty || []).forEach(o => pin(o, 'ob' + jeSel('o', o), ic('house'), { title: o.nazev }).on('click', () => S.add || vyber('o', o.id)));
  [...cizi, ...voda].forEach(w => pin(w, ST[w.stav][1] + (w.cizi ? ' cz' : '') + jeSel('w', w), ic(w.typ), { t: { zavada: '!', neovereno: '?' }[w.stav], title: nw(w) + ', ' + ST[w.stav][0], sub: w.stav === 'neovereno' ? 'neověřeno' : '' }).on('click', () => S.add || vyber('w', w.id)));
  if (S.add?.lat != null) pin(S.add, 'fire', '', { drag: 1, z: 900, title: 'Přetažením opravíte polohu' }).on('dragend', e => { const p = e.target.getLatLng(); S.add.lat = p.lat; S.add.lng = p.lng; S.add.presnost = null; duplicita(); });
}
function ukaz() {
  if (S.tab === 'z' && S.inc && !S.sel) {
    const n = poCeste()[0], b = L.latLngBounds([[S.inc.lat, S.inc.lng]]); if (n) { b.extend([n.w.lat, n.w.lng]); n.cara?.forEach(p => b.extend(p)); }
    map.fitBounds(b, { paddingTopLeft: [50, 80], paddingBottomRight: [70, 50], maxZoom: 17 });
  } else { const a = S.sel && (S.sel.k === 'w' ? [...voda, ...cizi] : objekty || []).find(i => i.id === S.sel.id); if (a) map.panTo([a.lat, a.lng]); }
}
const poloha = () => new Promise((ok, no) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => {
  const r = { lat: p.coords.latitude, lng: p.coords.longitude, presnost: Math.round(p.coords.accuracy) };
  moje.clearLayers(); L.circle([r.lat, r.lng], { radius: r.presnost, weight: 1, fillOpacity: .12, interactive: false, className: 'kruh' }).addTo(moje);
  L.circleMarker([r.lat, r.lng], { radius: 6, color: '#fff', weight: 3, fillColor: '#0b5cab', fillOpacity: 1, interactive: false }).addTo(moje); ok(r);
}, e => no(chyba(e.code === 1 ? 'Povolte prosím aplikaci přístup k poloze v nastavení telefonu' : 'Polohu se nepodařilo zjistit, najeďte na místo ručně')), { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }) : no(chyba('Zařízení polohu neumí')));

/* ---------- data ---------- */
async function zCache() {
  const c = await U.cti('obec:' + slug()).catch(() => 0);
  if (c) { obec = c.obec; voda = c.voda; cizi = c.cizi || []; obce = c.obce || []; cas = c.cas; role = c.role; }
  cekaji = await U.fronta().catch(() => []); promitni();
  trezor = await U.cti('trezor:' + slug()).catch(() => null) || null;
  trezorS = await U.cti('sdil:' + slug()).catch(() => 0) || []; await uklidS(() => true);
}
// zapůjčené karty: po konci platnosti nebo ukončení se zašifrovaná kopie smaže
async function uklidS(plati) {
  const n = trezorS.filter(t => new Date(t.do_kdy) > Date.now() && plati(t)); if (n.length === trezorS.length) return;
  trezorS = n; await (n.length ? U.uloz('sdil:' + slug(), n) : U.smaz('sdil:' + slug())).catch(() => 0);
}
const platne = l => l.filter(o => !o.do_kdy || new Date(o.do_kdy) > Date.now());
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
    obce = await q(sb.from('obce').select('id,slug,nazev,lat,lng,zoom').order('nazev')); const o = obce.find(o => o.slug === s);
    if (!o) { // obec byla smazaná: nesmí po ní v telefonu zůstat data ani plány
      for (const k of ['obec:', 'trezor:', 'sdil:', 'mapa:']) await U.smaz(k + s).catch(() => 0);
      obec = null; voda = []; cizi = []; kal = null; sdileni = []; trezorS = []; objekty = trezor = role = null; cas = 0; S.sel = S.inc = S.plan = null; throw chyba('Tahle obec v aplikaci není'); }
    const novaVoda = await vse(() => sb.from('voda').select(SL).eq('obec_id', o.id).order('nazev').order('id'));
    const okoli = (await vse(() => sb.from('voda').select(SL).neq('obec_id', o.id).gte('lat', o.lat - .07).lte('lat', o.lat + .07).gte('lng', o.lng - .11).lte('lng', o.lng + .11).order('id'))).map(w => ({ ...w, cizi: jmenoO(w.obec_id) }));
    if (session) {
      const cl = await q(sb.rpc('moje_clenstvi')); spravce = await q(sb.rpc('jsem_spravce')).catch(() => false);
      role = cl.find(c => c.obec_id === o.id)?.role || null;
      if (!citlive() && trezor) { await U.smaz('trezor:' + s); trezor = null; }
      sdileni = citlive() ? await q(sb.from('sdileni').select('id,obec_id,komu_obec,objekt_id,do_kdy').gt('do_kdy', new Date().toISOString()).order('do_kdy')).catch(e => { if (jeSit(e)) throw e; return []; }) : [];
      await uklidS(t => sdileni.some(x => x.id === t.id && x.komu_obec === o.id));
      kal = citlive() ? await nactiKal(o.id).catch(e => { if (jeSit(e)) throw e; return null; }) : null;
      objekty = role ? [...await nactiObjekty(o.id), ...spoj(await nactiPujcene(o.id))] : null;
    } else { role = null; objekty = null; spravce = false; sdileni = []; kal = null; }
    if (s !== slug()) return;
    const prvni = !obec || obec.id !== o.id; obec = o; voda = novaVoda; cizi = okoli; cas = Date.now(); online = true;
    await U.uloz('obec:' + s, { obec: o, voda: novaVoda, cizi: okoli, obce, cas, role }).catch(() => 0);
    cekaji = await U.fronta().catch(() => []); promitni();
    if (prvni) map.setView([o.lat, o.lng], o.zoom);
  } catch (e) { online = false; if (!tise || !jeSit(e)) toast(jeSit(e) ? 'Bez signálu, ukazuji uložená data' : e.message); }
  finally { bezi = false; }
  cekaji = await U.fronta().catch(() => cekaji); pise() ? (hlava(), kresli()) : render();
}
// pohotovost strojníků se do telefonu neukládá, je jen v paměti otevřené aplikace
async function nactiKal(id) {
  const od = K.posun(K.klic(new Date()), -1), [lide, dny, tyden, j] = await Promise.all([q(sb.rpc('strojnici', { p_obec: id })), vse(() => sb.from('pohotovost').select('user_id,den,stav,od,do').eq('obec_id', id).gte('den', od).order('den').order('user_id')),
    vse(() => sb.from('pohotovost_tyden').select('user_id,den,stav,od,do').eq('obec_id', id).order('user_id').order('den')), q(sb.from('jednotky').select('min_strojniku').eq('obec_id', id))]);
  return { lide, dny, tyden, min: j[0]?.min_strojniku || 2 };
}
const zapisKal = (f, h) => akce(async () => { await f(); kal = await nactiKal(obec.id); render(); }, h);
const zapisDny = (kdo, dny, stav, od = null, doT = null) => stav ? q(sb.from('pohotovost').upsert(dny.map(den => ({ obec_id: obec.id, user_id: kdo, den, stav, od, do: doT })), { onConflict: 'obec_id,user_id,den' }))
  : q(sb.from('pohotovost').delete().eq('obec_id', obec.id).eq('user_id', kdo).gte('den', dny[0]).lte('den', dny.at(-1)));
// karty, které nám na omezenou dobu zpřístupnila jiná obec
async function nactiPujcene(ja) {
  const p = sdileni.filter(x => x.komu_obec === ja), r = [];
  for (const id of new Set(p.map(x => x.obec_id))) { const ob = await nactiObjekty(id);
    for (const x of p.filter(x => x.obec_id === id)) r.push({ x, ob: ob.filter(o => !x.objekt_id || o.id === x.objekt_id).map(o => ({ ...o, cizi: jmenoO(id), do_kdy: x.do_kdy })) }); }
  return r;
}
const spoj = r => { const m = new Map(); for (const o of r.flatMap(x => x.ob)) if (!m.has(o.id) || m.get(o.id).do_kdy < o.do_kdy) m.set(o.id, o); return [...m.values()]; };
async function nactiObjekty(id) {
  const ob = await vse(() => sb.from('objekty').select('*').eq('obec_id', id).order('nazev').order('id'));
  if (!citlive()) return ob;
  const [ci, pl] = await Promise.all([vse(() => sb.from('objekty_citlive').select('*').eq('obec_id', id).order('objekt_id')), vse(() => sb.from('plany').select('*').eq('obec_id', id).order('nazev').order('id'))]);
  if (pl.length) { const u = await q(sb.storage.from('plany').createSignedUrls(pl.map(p => p.cesta), 3600)); pl.forEach((p, i) => p.img = u[i]?.signedUrl || ''); }
  return ob.map(o => ({ ...o, c: ci.find(c => c.objekt_id === o.id) || {}, plany: pl.filter(p => p.objekt_id === o.id) }));
}
const pise = () => N || rozepsano || S.add || S.edit || S.plan || S.ucet || $('panel').contains(document.activeElement) && /INPUT|SELECT/.test(document.activeElement.tagName);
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
    const n = []; for (const { x, ob } of await nactiPujcene(obec.id)) { for (const p of ob.flatMap(o => o.plany)) p.img = await naData(await q(sb.storage.from('plany').download(p.cesta)));
      n.push({ ...await U.zamkni(heslo, ob), id: x.id, do_kdy: x.do_kdy }); }
    trezorS = n; await (n.length ? U.uloz('sdil:' + slug(), n) : U.smaz('sdil:' + slug()));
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
const radek = (w, p) => `<li><button data-open="w" data-id="${w.id}"><span class="dot ${ST[w.stav][1]}">${ic(w.typ)}</span><span><b>${esc(nw(w))}</b><span class="soft">${esc(w.parametry || w.popis)}</span></span><span>${p}</span></button></li>`;
const pole = (id, n, v, o = '') => `<label for="${id}">${n}<input id="${id}" maxlength="${o.includes('DLOUHE') ? 300 : 100}" value="${esc(v)}" ${o.replace('DLOUHE', '')}></label>`;
const dl = r => `<dl>${r.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>`;
const karta = o => `${o.cizi ? `<p class="wait"><b>Výpomoc: ${esc(o.cizi)}.</b> Karta je zpřístupněná do ${kdy(o.do_kdy)}, jen ke čtení.</p>` : ''}${o.plany ? `<div><h3 style="margin-bottom:8px">Plány budovy</h3>${o.plany.length ? `<div class="plans">${o.plany.map((p, i) => `<button data-plan="${o.id}" data-i="${i}"><img src="${esc(p.img)}" alt="">${esc(p.nazev)}</button>`).join('')}</div>` : '<p class="soft">Zatím žádný plán.</p>'}</div>` : ''}${dl([...ZAKL.map(([k, n]) => [n, esc(o[k] || 'nevyplněno')]), ...(o.c ? CITL.map(([k, n]) => [n, esc(o.c[k] || 'nevyplněno')]) : [])])}`;
const odemykani = () => `<h2>Objekty jsou zamčené</h2><p>Bez signálu je otevřete heslem, které jste zadali při stažení. Uloženo ${kdy(trezor.cas)}.</p><form id="fodem">${pole('o-heslo', 'Heslo k offline datům', '', 'type="password" autocomplete="off" required')}<div><button class="go">Odemknout</button></div></form>`;
const umisti = n => `<h2>${n}</h2><p>Posuňte mapu tak, aby špička značky byla přesně na místě.</p>${S.add.presnost ? `<p><b>GPS přesnost ±${S.add.presnost} m.</b>${S.add.presnost > 15 ? ' To je málo, polohu prosím srovnejte podle mapy.' : ''}</p>` : ''}<div class="row"><button class="go" data-act="tady">Potvrdit polohu</button><button data-act="gps">Moje poloha</button><button data-act="zrus">Zrušit</button></div>`;
const V = {
  z() {
    const tl = `<button data-act="incgps">Hoří tady, kde stojím</button>`;
    if (!S.inc) return `${kal?.lide.length ? (l => `<div><button data-prejit="k">${ic('kal')}Strojníci teď k dispozici: ${l.length}</button></div>`)(K.ted(kal)) : ''}<h2>Kde hoří?</h2><p>Klepněte do mapy, vyberte objekt, nebo použijte svou polohu.</p><div>${tl}</div>`;
    const f = poCeste(), n = f[0], o = (objekty || []).find(o => o.id === S.inc.obj);
    const jak = n?.cara ? `<div><span>Vzdušnou čarou</span>${n.vzd} m</div>` : '';
    return `<h2>${o ? esc(o.nazev) : 'Zvolené místo zásahu'}</h2>${n ? `<div class="first"><header><span class="dot">${ic(n.w.typ)}</span><h3>${esc(nw(n.w))}</h3></header><div><big>${n.d} <small>m</small></big><p>${n.cara ? 'po cestě' : trasa.stav === 'pocita' ? 'vzdušnou čarou, počítám cestu…' : 'jen vzdušnou čarou, cestu se nepodařilo najít'}</p></div><div class="facts"><div><span>Hadice, nejméně</span>${Math.max(1, Math.ceil(n.d / 20))} × 20 m</div>${jak}<div><span>Kontrola</span>${den(n.w.kontrola)}${stare(n.w) ? ', starší než rok' : ''}</div></div><p>${[n.w.parametry, n.w.popis].filter(Boolean).map(esc).join('<br>')}${n.w.urceny ? '' : '<br>Není určený zdroj požární vody'}</p></div>` : '<p class="warn">Žádný zdroj není označený jako funkční.</p>'}`
      + `<div class="row">${navi(S.inc, 'Navigovat k zásahu')}${n ? navi(n.w, 'Navigovat k vodě') : ''}</div>`
      + (n ? blizko(S.inc).filter(x => x.w.stav !== 'schvaleno' && x.d < n.vzd).slice(0, 3).map(x => `<p class="warn"><b>Nespoléhat: ${esc(nw(x.w))}, ${x.d} m vzdušnou čarou.</b> ${ST[x.w.stav][0]}${x.w.popis ? ': ' + esc(x.w.popis) : ''}</p>`).join('') : '')
      + (f.length > 1 ? `<div><h3>Další funkční zdroje</h3><ul class="list">${f.slice(1, 4).map(x => radek(x.w, `<b>${x.d} m</b>${x.cara ? 'po cestě' : 'vzduchem'}`)).join('')}</ul></div>` : '') + (o ? karta(o) : '') + `<div>${tl}</div><p class="soft">Trasa vychází z uložené mapy a nezná uzavírky ani jednosměrky. Aktuální provoz ukáže navigace, ta potřebuje signál.</p>`;
  },
  w() {
    if (S.add) return S.add.lat == null ? umisti('Nový hydrant') : `<h2>Nový hydrant</h2><p>Přetažením žluté značky polohu ještě opravíte.</p><p class="warn" id="dup" hidden></p><form id="fw"><div><b class="nadpis">Fotografie</b><div class="row"><button type="button" class="go" data-act="foto">${ic('foto')}Vyfotit</button><label class="tl gal" for="w-foto"><input id="w-foto" type="file" accept="image/*">Z galerie</label></div></div><div id="prev"></div><p class="soft">Vyfoťte hydrant i okolí, bez lidí a značek aut.</p>${pole('w-nazev', 'Kde to je', '', 'required placeholder="např. vedle zastávky"').replace('"100"', '"60"')}${role ? `<label for="w-typ">Typ<select id="w-typ">${Object.entries(TYPY).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>` : ''}<label for="w-hl">Stav na pohled<select id="w-hl"><option value="nevim">Nevím</option><option value="ok">Vypadá v pořádku</option><option value="zavada">Je poškozený nebo nepřístupný</option></select></label>${pole('w-popis', 'Popis', '', 'DLOUHE')}<div class="row"><button class="go">Odeslat k ověření</button><button type="button" data-act="zrus">Zrušit</button></div></form>`;
    const w = S.sel?.k === 'w' && najdiW(S.sel.id);
    if (w) {
      const nove = w.stav === 'neovereno';
      return `<div><button data-act="zpet">Všechny zdroje</button></div><h2>${esc(w.nazev)}</h2>${nove ? `<p class="wait"><b>Neověřeno.</b> ${schvaluje() && !w.cizi ? 'Zkontrolujte ho na místě a rozhodněte.' : 'Čeká na ověření hasiči.'}</p>` : ''}<div id="foto"></div>`
        + dl([['Stav', chip(w)], ['Typ', TYPY[w.typ]], ['Parametry', esc(w.parametry || 'nevyplněno')], ['Popis', esc(w.popis || 'žádný')], ['Požární zdroj', w.urceny ? 'určený' : 'neurčený nebo neověřený'], ['Poslední kontrola', den(w.kontrola)], ...(w.cizi ? [['Spravuje', esc(w.cizi)]] : []), ['Přidal', (w.od_obcana ? 'občan' : 'obec nebo hasiči') + ', ' + den(w.vytvoreno)], ...(nove ? [['Hlášený stav', HL[w.hlaseno]]] : []), ['Souřadnice', w.lat.toFixed(6) + ', ' + w.lng.toFixed(6)]])
        + (schvaluje() && !w.ceka && !w.cizi ? `<form id="fk"><h3>${nove ? 'Ověření' : 'Zapsat kontrolu'}</h3>${pole('k-par', 'Parametry', w.parametry, 'placeholder="např. nadzemní, DN 100"')}<label for="k-urc">Určený zdroj požární vody<select id="k-urc"><option value="">Ne nebo nevím</option><option value="1" ${w.urceny ? 'selected' : ''}>Ano</option></select></label>${pole('k-popis', 'Popis nebo závada', w.popis, 'DLOUHE')}<label for="k-ok" style="display:flex;gap:10px;align-items:center"><input id="k-ok" type="checkbox" required style="width:24px;min-height:24px;margin:0;flex:none"> Kontroloval jsem ho osobně na místě</label><div class="row"><button class="go" value="schvaleno">Je funkční</button><button value="zavada">Má závadu</button></div></form><div><button data-act="smazw">${nove ? 'Zamítnout' : 'Smazat zdroj'}</button></div>` : '');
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
    const upr = role === 'velitel' && online && !o?.cizi;
    if (o) return `<div><button data-act="zpet">Všechny objekty</button></div><h2>${esc(o.nazev)}</h2>${karta(o)}<div class="row"><button class="go" data-act="incobj">Zásah v tomto objektu</button>${upr ? '<button data-act="uprav">Upravit</button><button data-act="smazo">Smazat</button>' : ''}</div>${upr ? `<form id="fp"><h3>Přidat plán patra</h3>${pole('p-nazev', 'Patro', '', 'required placeholder="např. 1. patro"').replace('"100"', '"40"')}<label for="p-soubor">Fotka nebo obrázek plánu<input id="p-soubor" type="file" accept="image/*" required></label><div><button class="go">${ic('plus')}Nahrát plán</button></div></form>` : ''}`;
    return `<h2>Rizikové objekty</h2>${objekty.length ? `<ul class="list">${objekty.map(o => `<li><button data-open="o" data-id="${o.id}"><span class="dot ob">${ic('house')}</span><span><b>${esc(nw(o))}</b><span class="soft">${o.cizi ? 'zpřístupněno do ' + kdy(o.do_kdy) : esc(o.rizika || 'rizika nevyplněna')}</span></span><span>${o.plany?.length ? `<span class="chip">Plány: ${o.plany.length}</span>` : ''}</span></button></li>`).join('')}</ul>` : '<p>Zatím žádný objekt.</p>'}${upr ? `<div><button class="go" data-act="pridat">${ic('plus')}Přidat objekt</button></div>` : ''}`;
  },
  ucet() {
    const z = '<div><button data-act="zavri">Zpět na mapu</button></div>';
    const off = `<form id="foff"><h3>Offline režim</h3><p>${stazena ? 'Mapa je v telefonu, stažená ' + kdy(stazena) + '.' : 'Mapa zatím v telefonu není.'}${citlive() ? trezor ? ` Objekty a plány jsou stažené ${kdy(trezor.cas)}.` : ' Objekty a plány zatím stažené nejsou.' : ''}</p>${citlive() ? pole('f-heslo', 'Heslo k offline objektům a plánům, aspoň 10 znaků', '', 'type="password" minlength="10" autocomplete="new-password" required') + pole('f-heslo2', 'Heslo znovu', '', 'type="password" autocomplete="new-password" required') + '<p class="soft">Heslo si zapamatujte, obnovit nejde. Bez něj data v telefonu nikdo nepřečte. Po změně plánů stáhněte data znovu.</p>' : ''}<div><button class="go">Stáhnout do telefonu</button></div></form>`;
    const vo = obce.length > 1 ? `<label for="u-obec">Zobrazená obec<select id="u-obec">${obce.map(o => `<option value="${o.slug}" ${o.slug === slug() ? 'selected' : ''}>${esc(o.nazev)}</option>`).join('')}</select></label>` : '';
    if (!user) return z + (S.mail ? `<h2>Zadejte kód</h2><p>Poslali jsme ho na ${esc(S.mail)}.</p><form id="fkod">${pole('l-kod', 'Kód z e-mailu', '', 'inputmode="numeric" autocomplete="one-time-code" required')}<div class="row"><button class="go">Přihlásit</button><button type="button" data-act="jiny">Jiný e-mail</button></div></form>` : `<h2>Přihlášení</h2><p>Heslo nepotřebujete, na e-mail vám přijde kód. E-mail slouží jen k přihlášení a proti falešným hlášením, na mapě se neukazuje. Na tomto zařízení pak zůstanete přihlášení, dokud se neodhlásíte. V anonymním okně si to prohlížeč nepamatuje.</p><form id="fmail">${pole('l-mail', 'E-mail', '', 'type="email" autocomplete="email" required')}<div><button class="go">Poslat kód</button></div></form>`) + vo + off;
    return z + `<h2>${esc(user.email)}</h2><p>${[spravce ? 'Správce aplikace' : '', role ? ROLE[role] + ', ' + esc(obec?.nazev) : spravce ? '' : 'Občan'].filter(Boolean).join('<br>')}</p>` + vo + off
      + '<div><button data-act="odhlas">Odhlásit</button></div>';
  },
  k: () => !kal ? `<h2>Strojníci</h2><p>${online ? 'Kalendář v databázi ještě chybí. Správce musí spustit soubor 06_strojnici.sql.' : 'Kalendář potřebuje připojení.'}</p>` : `${online ? '' : `<p class="warn">Bez spojení, stav z ${kdy(cas)}. Změny teď nejde uložit.</p>`}` + K.obrazovka(kal, S, { esc, ic, velitel: role === 'velitel', online }),
  s() {
    if (!online) return '<h2>Správa</h2><p>Správa lidí a obcí potřebuje připojení.</p>';
    if (S.clen) { const c = S.clen, ja = c.email === user.email && !spravce;
      return `<div><button data-act="szpet">Zpět na seznam</button></div><h2>${c.email ? 'Upravit člověka' : 'Přidat člověka'}</h2><form id="fclen">${pole('m-jmeno', 'Jméno', c.jmeno, 'autocomplete="off"').replace('"100"', '"80"')}${pole('m-mail', 'E-mail, kterým se přihlašuje', c.email, 'type="email" required autocomplete="off"' + (c.email ? ' readonly' : ''))}<fieldset><legend>Oprávnění</legend>${Object.keys(ROLE).map(k => `<label class="volba" for="r-${k}"><input id="r-${k}" type="radio" name="role" value="${k}" ${(c.role || 'hasic') === k ? 'checked' : ''} ${ja ? 'disabled' : ''}><span><b>${ROLE[k]}</b><span class="soft">${ROLEP[k]}</span></span></label>`).join('')}</fieldset><label class="volba" for="m-stroj"><input id="m-stroj" type="checkbox" ${c.strojnik ? 'checked' : ''}><span><b>Strojník</b><span class="soft">objeví se v kalendáři pohotovosti, jen pro velitele a hasiče</span></span></label><div class="row"><button class="go">Uložit</button>${c.email && !ja ? `<button type="button" data-odeber="${esc(c.email)}">Odebrat přístup</button>` : ''}</div>${c.email ? '' : '<p class="soft">Oprávnění dostane, jakmile se poprvé přihlásí tímto e-mailem. Pozvánka se sama neposílá, dejte mu adresu aplikace.</p>'}</form>`; }
    if (S.sdil) return `<div><button data-act="szpet">Zpět na seznam</button></div><h2>Zpřístupnit objekty</h2><p>Hasiči vybrané obce uvidí karty včetně klíčů, uzávěrů a plánů. Nic v nich nezmění. Úředníci a starosta je neuvidí.</p><form id="fsdil"><label for="s-obec">Komu<select id="s-obec" required><option value="">Vyberte obec</option>${obce.filter(o => o.id !== obec.id).map(o => `<option value="${o.id}">${esc(o.nazev)}</option>`).join('')}</select></label><label for="s-objekt">Co<select id="s-objekt" required><option value="">Vyberte</option>${(objekty || []).filter(o => !o.cizi).map(o => `<option value="${o.id}">Jen ${esc(o.nazev)}</option>`).join('')}<option value="vse">Všechny objekty obce</option></select></label><label for="s-doba">Na jak dlouho<select id="s-doba"><option value="6">6 hodin</option><option value="24">24 hodin</option><option value="72">3 dny</option><option value="168">7 dní</option></select></label><p class="warn">Přístup skončí sám a můžete ho ukončit dřív. Kdo si karty stáhne do telefonu a je bez signálu, uvidí je až do konce doby.</p><div><button class="go">Zpřístupnit</button></div></form>`;
    const u = S.obecU;
    if (u) { const tady = u.slug === slug(), sh = u.souhrn;
      return `<div><button data-act="szpet">Zpět na seznam</button></div><h2>${esc(u.nazev)}</h2>${tady ? '' : `<div><button data-prejdi="${u.slug}">${ic('house')}Otevřít tuto obec</button></div>`}<form id="fupob"><h3>Upravit</h3>${pole('e-nazev', 'Název', u.nazev, 'required').replace('"100"', '"60"')}${tady ? '<label class="volba" for="e-stred"><input id="e-stred" type="checkbox"><span><b>Uložit výchozí pohled</b><span class="soft">mapa se bude otevírat tak, jak ji máte teď nastavenou</span></span></label>' : '<p class="soft">Výchozí pohled na mapu nastavíte po otevření obce.</p>'}<p class="soft">Adresa #${u.slug} se nemění, aby fungovaly odkazy.</p><div><button class="go">Uložit</button></div></form>`
        + (u.slug === OBEC ? '<p class="warn">Tuhle obec smazat nejde, aplikace ji má nastavenou jako výchozí v config.js.</p>' : `<form id="fsmob"><h3>Smazat obec</h3><p class="warn">${sh ? `Nevratně zmizí: vodní zdroje ${sh.voda}, objekty ${sh.objekty}, plány ${sh.plany}, lidé s přístupem ${sh.lide}, včetně fotek.` : 'Nevratně zmizí všechny hydranty, objekty, plány, fotky i přístupy lidí.'}</p>${pole('d-nazev', `Pro potvrzení opište název: ${esc(u.nazev)}`, '', 'required autocomplete="off"')}<div><button>Smazat obec</button></div></form>`); }
    const h = S.hledani;
    if (h) return `<div><button data-act="szpet">Zpět na seznam</button></div><h2>Přidat obec</h2>${h.misto ? `<p>${esc(h.misto.display_name)}</p><form id="fobec">${pole('b-nazev', 'Název', h.nazev, 'required').replace('"100"', '"60"')}${pole('b-slug', 'Zkratka do adresy', h.slug, 'required pattern="[a-z0-9\\-]{2,40}"')}${pole('b-velitel', 'E-mail velitele, nepovinné', '', 'type="email"')}<p class="soft">Bez e-mailu budete velitelem vy.</p><div><button class="go">Založit obec</button></div></form>` : `<form id="fhledej">${pole('b-hledej', 'Název obce', h.nazev, 'required')}<div><button class="go">Najít</button></div></form>${h.vysledky ? h.vysledky.length ? `<ul class="list">${h.vysledky.map((v, i) => `<li><button data-misto="${i}"><span class="dot ob">${ic('house')}</span><span><b>${esc(v.display_name.split(',')[0])}</b><span class="soft">${esc(v.display_name.split(',').slice(1).join(','))}</span></span><span></span></button></li>`).join('')}</ul><p class="soft">Hledání: OpenStreetMap Nominatim</p>` : '<p>Nic jsem nenašel, zkuste přidat okres.</p>' : ''}`}`;
    return `<h2>Lidé, ${esc(obec?.nazev)}</h2><div><button class="go" data-act="novyclen">${ic('plus')}Přidat člověka</button></div>${clenove ? clenove.length ? `<ul class="list">${clenove.map((c, i) => `<li><button data-clen="${i}"><span class="dot ob">${ic('lide')}</span><span><b>${esc(c.jmeno || c.email)}</b><span class="soft">${[c.jmeno ? esc(c.email) : '', c.strojnik ? 'strojník' : ''].filter(Boolean).join('<br>')}${c.ceka ? (c.jmeno || c.strojnik ? '<br>' : '') + 'ještě se nepřihlásil' : ''}</span></span><span><span class="chip">${ROLE[c.role].split(',')[0]}</span></span></button></li>`).join('')}</ul>` : '<p>Zatím nikdo.</p>' : '<p>Načítám…</p>'}`
      + (role === 'velitel' ? `<h2>Výpomoc sousedů</h2>${(l => l.length ? `<ul class="list">${l.map(x => `<li class="sdl"><span class="dot ob">${ic('house')}</span><span class="tx"><b>${esc(jmenoO(x.komu_obec))}</b><span class="soft">${x.objekt_id ? esc((objekty || []).find(o => o.id === x.objekt_id)?.nazev || 'jeden objekt') : 'všechny objekty'}, do ${kdy(x.do_kdy)}</span></span><button data-ukonci="${x.id}">Ukončit</button></li>`).join('')}</ul>` : '<p>Vaše objekty teď nevidí žádná jiná jednotka.</p>')(sdileni.filter(x => x.obec_id === obec.id))}${obce.length > 1 ? '<div><button data-act="novesdil">Zpřístupnit objekty</button></div>' : '<p class="soft">Nejdřív musí být v aplikaci další obec.</p>'}` : '')
      + (spravce ? `<h2>Obce</h2><ul class="list">${obce.map(o => `<li><button data-obec="${o.slug}"><span class="dot ob">${ic('house')}</span><span><b>${esc(o.nazev)}</b><span class="soft">#${o.slug}</span></span><span>${o.slug === slug() ? '<span class="chip">zobrazená</span>' : 'Upravit'}</span></button></li>`).join('')}</ul><div><button data-act="novaobec">${ic('plus')}Přidat obec</button></div>` : '');
  }
};
function hlava() {
  $('titul').textContent = 'Požární mapa' + (obec ? ' ' + obec.nazev : ''); document.title = $('titul').textContent;
  $('stav').textContent = !sb ? 'Aplikace není nastavená' : (cekaji.length ? `Čeká na odeslání: ${cekaji.length} · ` : '') + (online ? 'Aktualizováno ' + kdy(cas) : cas ? 'Bez spojení, data z ' + kdy(cas) : 'Zatím žádná data');
  $('ucet').textContent = user ? 'Účet' : 'Přihlásit';
}
let posl = '', posledni = '';
function render() {
  if (objekty) objekty = platne(objekty);
  const smi = { z: role, w: true, o: role, k: citlive(), s: role === 'velitel' || spravce }; if (!smi[S.tab]) S.tab = 'w';
  document.querySelectorAll('nav button').forEach(b => { const t = b.dataset.tab, c = schvaluje() && t === 'w' ? voda.filter(w => w.stav === 'neovereno').length : 0; b.hidden = !smi[t];
    const h = ic({ z: 'fire', w: 'drop', o: 'house', k: 'kal', s: 'lide' }[t]) + { z: 'Zásah', w: 'Voda', o: 'Objekty', k: 'Strojníci', s: 'Správa' }[t] + (c ? `<em aria-label="čeká na ověření">${c}</em>` : ''); if (b.h !== h) b.innerHTML = b.h = h; b.setAttribute('aria-pressed', t === S.tab && !S.ucet); });
  hlava(); $('kob').hidden = !role;
  const u = S.add && S.add.lat == null;
  $('hint').textContent = u ? 'Najeďte značkou na místo' : { z: 'Klepněte do mapy, kde hoří', w: 'Klepněte na zdroj', o: 'Klepněte na objekt', k: '', s: '' }[S.tab]; $('hint').hidden = !$('hint').textContent;
  const html = !sb ? '<h2>Chybí nastavení</h2><p>Vyplňte soubor config.js podle návodu.</p>' : S.ucet ? V.ucet() : V[S.tab]();
  if (html !== posledni) { $('panel').innerHTML = posledni = html; rozepsano = false; } // stejný obsah se nepřepisuje, aby neutíkal pod prstem
  $('cross').toggleAttribute('hidden', !u); $('sheet').dataset.s = u ? 'auto' : S.sheet;
  const k = [S.tab, S.sel?.id, S.add ? S.add.lat == null ? 1 : 2 : 0, S.edit, S.ucet, !!S.mail, S.clen?.email, !!S.hledani, S.obecU?.id, !!S.sdil, S.tyden, S.vice].join(); if (k !== posl) { posl = k; $('body').scrollTop = 0; }
  kresli(); duplicita(); fotka(); plan();
}
function duplicita() { const e = $('dup'); if (!e || S.add?.lat == null) return; const n = blizko(S.add)[0]; e.hidden = !(n && n.d <= 40); if (n) e.textContent = `Jen ${n.d} m odtud už je „${nw(n.w)}“. Není to tentýž?`; }
let fotoUrl = {};
async function fotka() {
  const w = S.sel?.k === 'w' && najdiW(S.sel.id), e = $('foto'); if (!e || !w?.foto || e.firstChild) return;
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
  const zn = p.znacky.filter(a => MK[a.t]), m = P.sel != null && zn[P.sel], upr = role === 'velitel' && online && !o.cizi;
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
{ // panel jde za prstem, po puštění doskočí na nejbližší výšku
  const g = $('grab'), sh = $('sheet'), M = document.querySelector('main'); let y0 = 0, h0 = 0, tah = false, dole = false;
  const vyska = { min: () => 102, half: () => M.clientHeight * .46, full: () => M.clientHeight * .88 };
  g.onpointerdown = e => { if (sh.dataset.s === 'auto') return; dole = true; tah = false; y0 = e.clientY; h0 = sh.offsetHeight; g.setPointerCapture(e.pointerId); };
  g.onpointermove = e => { if (!dole) return; const d = y0 - e.clientY; if (!tah && Math.abs(d) < 8) return; tah = true; sh.style.transition = 'none'; sh.style.height = Math.max(102, Math.min(vyska.full(), h0 + d)) + 'px'; };
  const pust = () => { if (!dole) return; dole = false; if (!tah) return; const h = sh.offsetHeight; S.sheet = Object.keys(vyska).sort((a, b) => Math.abs(vyska[a]() - h) - Math.abs(vyska[b]() - h))[0]; sh.style.transition = sh.style.height = ''; sh.dataset.s = S.sheet; };
  g.onpointerup = g.onpointercancel = pust;
  g.onclick = () => { if (tah) { tah = false; return; } if (sh.dataset.s === 'auto') return; S.sheet = S.sheet === 'half' ? 'full' : 'half'; sh.dataset.s = S.sheet; };
}
document.querySelector('nav').onclick = e => { const b = e.target.closest('button'); if (!b) return; S.tab = b.dataset.tab; S.sel = S.add = S.clen = S.hledani = S.obecU = S.sdil = S.den = S.mesic = S.cast = null; S.tyden = S.vice = false; if (S.tab === 'k') S.sheet = 'full'; if (S.tab === 's') { S.sheet = 'full'; if (online) nactiCleny(); } S.edit = S.ucet = false; if (S.sheet === 'min') S.sheet = 'half'; render(); ukaz(); };
const ucet = () => { S.ucet = true; S.sel = S.add = null; S.edit = false; S.sheet = 'full'; render(); };
$('ucet').onclick = ucet;
const nactiCleny = () => akce(async () => { clenove = await q(sb.rpc('seznam_clenu', { p_obec: obec.id })); if (S.tab === 's') render(); });
const A = {
  pridat() { if (!user) { toast('Nejdřív se prosím přihlaste e-mailem'); return ucet(); } S.add = {}; S.sel = null; },
  zrus() { S.add = null; S.edit = false; }, zpet() { S.sel = null; }, uprav() { S.edit = true; }, zavri() { S.ucet = false; S.sheet = 'half'; }, jiny() { S.mail = null; },
  tady() { map.invalidateSize({ animate: false }); const c = map.getCenter(), g = S.add.gps, p = g && L.latLng(g.lat, g.lng).distanceTo(c) < 1 ? g.presnost : null; S.add = { lat: c.lat, lng: c.lng, presnost: p }; S.sheet = 'half'; },
  async gps() { const a = S.add; try { const p = await poloha(); if (S.add !== a) return; a.gps = p; a.presnost = p.presnost; map.invalidateSize({ animate: false }); map.setView([p.lat, p.lng], 18, { animate: false }); } catch (e) { toast(e.message); } },
  async incgps() { try { const p = await poloha(); S.inc = p; S.sel = null; render(); ukaz(); } catch (e) { toast(e.message); } },
  incobj() { const o = objekty.find(o => o.id === S.sel.id); S.tab = 'z'; S.inc = { lat: o.lat, lng: o.lng, obj: o.id }; S.sel = null; setTimeout(ukaz); },
  smazw() { const w = voda.find(w => w.id === S.sel.id); if (!confirm(`Smazat „${w.nazev}“? Nejde to vrátit.`)) return;
    akce(async () => { if (!(await q(sb.from('voda').delete().eq('id', w.id).select('id'))).length) throw chyba('Nepodařilo se smazat'); if (w.foto) await sb.storage.from('fotky').remove([w.foto]); S.sel = null; await obnov(); render(); }, 'Smazáno'); },
  smazo() { const o = objekty.find(o => o.id === S.sel.id); if (!confirm(`Smazat objekt „${o.nazev}“ i s plány? Nejde to vrátit.`)) return;
    akce(async () => { await q(sb.from('objekty').delete().eq('id', o.id)); if (o.plany?.length) await sb.storage.from('plany').remove(o.plany.map(p => p.cesta)); S.sel = null; await obnov(); render(); }, 'Smazáno'); },
  novesdil() { S.sdil = {}; }, novyclen() { S.clen = { email: '', role: 'hasic', jmeno: '' }; }, novaobec() { S.hledani = { nazev: '' }; }, szpet() { if (S.hledani?.misto) S.hledani.misto = null; else S.clen = S.hledani = S.obecU = S.sdil = null; },
  async odhlas() { if (cekaji.length && !confirm('V telefonu jsou neodeslané změny. Odešlou se až po dalším přihlášení tímto účtem. Odhlásit?')) return;
    await sb.auth.signOut({ scope: 'local' }); await U.smaz('trezor:' + slug()); await U.smaz('sdil:' + slug()); const c = await U.cti('obec:' + slug()); if (c) await U.uloz('obec:' + slug(), { ...c, role: null }); trezor = objekty = role = user = clenove = kal = null; spravce = false; sdileni = []; trezorS = []; S.ucet = false; S.tab = 'w'; S.sheet = 'half'; render(); },
  csv() { const c = s => { s = String(s ?? '').replace(/^[=+@\t\r-]/, "'$&"); return '"' + s.replace(/"/g, '""') + '"'; };
    const t = '\ufeff' + [['Název', 'Typ', 'Parametry', 'Šířka', 'Délka', 'Stav', 'Určený zdroj', 'Poslední kontrola', 'Popis', 'Přidal občan'], ...voda.map(w => [w.nazev, TYPY[w.typ], w.parametry, w.lat.toFixed(6).replace('.', ','), w.lng.toFixed(6).replace('.', ','), ST[w.stav][0], w.urceny ? 'ano' : 'ne', den(w.kontrola), w.popis, w.od_obcana ? 'ano' : 'ne'])].map(r => r.map(c).join(';')).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'text/csv' })); a.download = `voda-${slug()}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
};
$('panel').onclick = async e => { const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.act === 'foto') { const a = S.add, f = await vyfot(); if (f) await dejFoto(f, a); return; }
  if (b.dataset.plan) { S.plan = { o: b.dataset.plan, i: +b.dataset.i }; return plan(); }
  if (b.dataset.open) return vyber(b.dataset.open, b.dataset.id);
  if (b.dataset.odeber) { if (confirm(`Odebrat přístup: ${b.dataset.odeber}?`)) await akce(() => q(sb.rpc('nastav_clena', { p_obec: obec.id, p_email: b.dataset.odeber, p_role: null })), 'Přístup odebrán').then(() => S.clen = null); return nactiCleny(); }
  if (b.dataset.clen) { S.clen = clenove[+b.dataset.clen]; return render(); }
  if (b.dataset.prejit) { document.querySelector(`[data-tab=${b.dataset.prejit}]`).click(); return; }
  if (b.dataset.den) { S.den = S.den === b.dataset.den ? null : b.dataset.den; S.cast = null; render(); $('denbox')?.scrollIntoView({ block: 'nearest' }); return; }
  if (b.dataset.stav) { const k = b.dataset.kdo, t = b.dataset.stav, z = b.getAttribute('aria-pressed') === 'true'; if (t === 'cast' && !(z && S.cast === k)) { S.cast = k; return render(); } S.cast = null; b.disabled = true; return zapisKal(() => zapisDny(k, [S.den], z ? null : t)).then(() => b.disabled = false); }
  if (b.dataset.k) { const k = b.dataset.k; if (k === 'zpet') S.tyden = S.vice = false; else if (k === 'tyden' || k === 'vice') S[k] = true; else { const [r, m] = (S.mesic || K.klic(new Date()).slice(0, 7)).split('-').map(Number); S.mesic = K.klic(new Date(r, m - 1 + (k === '+' ? 1 : -1), 1, 12)).slice(0, 7); S.den = null; } rozepsano = false; return render(); }
  if (b.dataset.ukonci) { if (!confirm('Ukončit přístup? Kdo má karty stažené a je bez signálu, o ně přijde až po připojení nebo na konci doby.')) return; await akce(() => q(sb.rpc('ukonci_sdileni', { p_id: b.dataset.ukonci })).then(() => sdileni = sdileni.filter(x => x.id !== b.dataset.ukonci)), 'Přístup ukončen'); render(); return obnov(); }
  if (b.dataset.prejdi) { location.hash = b.dataset.prejdi; return; }
  if (b.dataset.obec) { const o = S.obecU = { ...obce.find(o => o.slug === b.dataset.obec) }; render();
    return akce(async () => { o.souhrn = (await q(sb.rpc('souhrn_obce', { p_obec: o.id })))[0]; if (S.obecU === o && !rozepsano) render(); }); }
  if (b.dataset.misto) { const h = S.hledani; h.misto = h.vysledky[+b.dataset.misto]; h.nazev = h.misto.display_name.split(',')[0]; h.slug = h.nazev.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40); if (obce.some(o => o.slug === h.slug)) h.slug += '-2'; return render(); }
  const f = A[b.dataset.act]; if (f) { await f(); render(); } };
$('panel').addEventListener('input', () => rozepsano = true);
$('panel').onchange = async e => {
  if (e.target.id === 'k-min') { rozepsano = false; return zapisKal(() => q(sb.from('jednotky').upsert({ obec_id: obec.id, min_strojniku: +e.target.value })), 'Uloženo'); }
  if (/^t\d$/.test(e.target.id)) { document.querySelector(`[data-casy=${e.target.id}]`).hidden = e.target.value !== 'cast'; return; }
  if (e.target.id === 'u-obec') { location.hash = e.target.value; return; }
  if (e.target.id === 'filter') { S.filter = e.target.value; rozepsano = false; render(); }
  if (e.target.id === 'w-foto' && e.target.files[0]) { const f = e.target.files[0]; e.target.value = ''; await dejFoto(f, S.add); }
};
async function dejFoto(f, a) { if (!a) return; try { const r = await zmensi(f, 1280, .78); if (S.add !== a) return; a.foto = r.b; rozepsano = true; const i = new Image(); i.className = 'photo'; i.alt = 'Náhled fotky hydrantu'; i.src = URL.createObjectURL(r.b); i.onload = () => URL.revokeObjectURL(i.src); $('prev')?.replaceChildren(i); } catch (x) { toast(x.message); } }
const v = i => $(i).value.trim();
const F = {
  async fmail() { const m = v('l-mail'); try { await q(sb.auth.signInWithOtp({ email: m })); } catch (e) { throw jeSit(e) ? e : chyba(/sending/i.test(e.message) ? 'E-mail se nepodařilo odeslat. Zkontrolujte SMTP v Supabase.' : e.status === 429 ? 'Moc pokusů, zkuste to za minutu.' : e.message); } S.mail = m; render(); },
  async fkod() { const d = await q(sb.auth.verifyOtp({ email: S.mail, token: v('l-kod').replace(/\s/g, ''), type: 'email' })); user = d.user; navigator.storage?.persist?.().catch(() => 0); S.mail = null; rozepsano = false; S.ucet = false; S.sheet = 'half'; await obnov(); render(); toast(role ? 'Přihlášeno: ' + ROLE[role] : 'Přihlášeno'); },
  async fodem() { try { const h = $('o-heslo').value, l = await U.odemkni(h, trezor), z = []; for (const t of trezorS) z.push({ ob: await U.odemkni(h, t) }); objekty = [...l, ...spoj(z)]; } catch { throw chyba('Heslo nesouhlasí'); } render(); },
  async foff() { const h = citlive() ? $('f-heslo').value : null; rozepsano = false; if (h !== null && h !== $('f-heslo2').value) throw chyba('Hesla se neshodují'); toast('Stahuji…'); await stahni(h); render(); },
  async fclen() { const role = document.querySelector('#fclen [name=role]:checked').value; await q(sb.rpc('nastav_clena', { p_obec: obec.id, p_email: v('m-mail'), p_role: role, p_jmeno: v('m-jmeno'), p_strojnik: $('m-stroj').checked && !['starosta', 'urednik'].includes(role) })); if (citlive()) kal = await nactiKal(obec.id).catch(() => kal); S.clen = null; rozepsano = false; toast('Uloženo'); await nactiCleny(); },
  async fcast() { const a = v('c-od'), b = v('c-do'), k = S.cast; if (!a || !b || a === b) throw chyba('Zadejte různý čas od a do'); await zapisDny(k, [S.den], 'cast', a, b); S.cast = null; rozepsano = false; kal = await nactiKal(obec.id); render(); },
  async ftyden() { const ja = kal.lide.find(l => l.ja).user_id, r = []; for (let i = 0; i < 7; i++) { const s = v('t' + i), c = s === 'cast', od = c ? v(`t${i}-od`) : null, doT = c ? v(`t${i}-do`) : null; if (c && (!od || !doT || od === doT)) throw chyba('U části dne zadejte různý čas od a do'); if (s) r.push({ obec_id: obec.id, user_id: ja, den: i + 1, stav: s, od, do: doT }); }
    if (r.length) await q(sb.from('pohotovost_tyden').upsert(r, { onConflict: 'obec_id,user_id,den' })); for (let i = 1; i < 8; i++) if (!r.some(x => x.den === i) && kal.tyden.some(t => t.user_id === ja && t.den === i)) await q(sb.from('pohotovost_tyden').delete().eq('obec_id', obec.id).eq('user_id', ja).eq('den', i));
    S.tyden = false; rozepsano = false; kal = await nactiKal(obec.id); render(); toast('Týden uložen'); },
  async fvice() { const a = v('v-od'), b = v('v-do'), d = []; if (b < a) throw chyba('Konec je před začátkem'); for (let k = a; k <= b; k = K.posun(k, 1)) { if (d.length >= 92) throw chyba('Najednou nejvýš 3 měsíce'); d.push(k); }
    await zapisDny(kal.lide.find(l => l.ja).user_id, d, v('v-stav') || null); S.vice = false; S.mesic = a.slice(0, 7); rozepsano = false; kal = await nactiKal(obec.id); render(); toast('Uloženo'); },
  async fsdil() { const x = v('s-objekt'); await q(sb.rpc('sdilej', { p_obec: obec.id, p_komu: v('s-obec'), p_objekt: x === 'vse' ? null : x, p_hodin: +v('s-doba') })); sdileni = await q(sb.from('sdileni').select('id,obec_id,komu_obec,objekt_id,do_kdy').gt('do_kdy', new Date().toISOString()).order('do_kdy')); S.sdil = null; rozepsano = false; render(); toast('Zpřístupněno'); },
  async fupob() { const u = S.obecU, st = $('e-stred')?.checked, c = map.getCenter(), n = v('e-nazev');
    await q(sb.rpc('uprav_obec', { p_obec: u.id, p_nazev: n, p_lat: st ? c.lat : null, p_lng: st ? c.lng : null, p_zoom: st ? Math.round(map.getZoom()) : null })); S.obecU = null; rozepsano = false; obce = obce.map(o => o.id === u.id ? { ...o, nazev: n } : o); render(); await obnov(); render(); toast('Obec uložena'); },
  async fsmob() { const u = S.obecU, n = v('d-nazev'); if (n !== u.nazev) throw chyba('Opsaný název nesouhlasí');
    await q(sb.rpc('smaz_obec', { p_obec: u.id, p_potvrzeni: n })); let zbylo = false;
    try { for (let i = 0; i < 50; i++) { const f = await q(sb.rpc('osirele_soubory')); if (!f.length) break; let k = 0;
      for (const s of ['fotky', 'plany']) { const c = f.filter(x => x.slozka === s).map(x => x.cesta); for (let j = 0; j < c.length; j += 100) k += (await q(sb.storage.from(s).remove(c.slice(j, j + 100)))).length; }
      if (!k) { zbylo = true; break; } } } catch { zbylo = true; }
    for (const k of ['obec:', 'trezor:', 'sdil:', 'mapa:']) await U.smaz(k + u.slug).catch(() => 0);
    S.obecU = null; rozepsano = false; obce = obce.filter(o => o.id !== u.id); if (u.slug !== slug()) render(); toast(zbylo ? 'Obec smazána, některé soubory se ale nepodařilo odstranit. Zkontrolujte Storage v Supabase.' : 'Obec smazána');
    if (u.slug === slug()) { location.hash = OBEC; return; } await obnov(); render(); },
  async fhledej() { const h = S.hledani; h.nazev = v('b-hledej'); const o = await fetch('https://nominatim.openstreetmap.org/search?' + new URLSearchParams({ q: h.nazev, countrycodes: 'cz', format: 'jsonv2', limit: 8, 'accept-language': 'cs', featureType: 'settlement' })); if (!o.ok) throw chyba('Hledání teď nefunguje, zkuste to za chvíli'); h.vysledky = await o.json(); rozepsano = false; render(); },
  async fobec() { const h = S.hledani, m = h.misto, [j, sv, z, vy] = m.boundingbox.map(Number), sl = v('b-slug'), o = .02, r = (a, b, st) => Math.abs(b - a) > .4 ? [st - .2, st + .2] : [a - o, b + o], [z2, v2] = r(z, vy, +m.lon), [j2, s2] = r(j, sv, +m.lat);
    await q(sb.rpc('zaloz_obec', { p_slug: sl, p_nazev: v('b-nazev'), p_lat: +m.lat, p_lng: +m.lon, p_zapad: z2, p_jih: j2, p_vychod: v2, p_sever: s2, p_velitel: v('b-velitel') })); S.hledani = null; rozepsano = false; toast('Obec založena. Mapu do telefonu vytvoří nejbližší nasazení na GitHubu.'); await obnov(); render(); },
  async fw() { const id = crypto.randomUUID(), a = S.add, d = { id, obec_id: obec.id, typ: $('w-typ') ? v('w-typ') : 'H', nazev: v('w-nazev'), lat: a.lat, lng: a.lng, presnost: a.presnost ?? null, popis: v('w-popis'), hlaseno: v('w-hl'), foto: a.foto ? `${obec.id}/${user.id}/${id}.jpg` : null }; S.add = null; S.sel = { k: 'w', id }; rozepsano = false; await zaradit({ druh: 'novy', data: d, foto: a.foto || null }); },
  async fk(b) { const w = voda.find(w => w.id === S.sel.id); rozepsano = false; await zaradit({ druh: 'kontrola', id: w.id, zmeneno: w.zmeneno, data: { stav: b.value, parametry: v('k-par'), popis: v('k-popis'), urceny: !!v('k-urc'), kontrola: new Date().toISOString() } }); render(); },
  async fo() { const n = !!S.add, id = n ? crypto.randomUUID() : S.sel.id, z = { nazev: v('o-nazev') }, c = { objekt_id: id, obec_id: obec.id }; ZAKL.forEach(([k]) => z[k] = v('o-' + k)); CITL.forEach(([k]) => c[k] = v('c-' + k));
    await q(n ? sb.from('objekty').insert({ ...z, id, obec_id: obec.id, lat: S.add.lat, lng: S.add.lng }) : sb.from('objekty').update({ ...z, zmeneno: new Date().toISOString() }).eq('id', id)); await q(sb.from('objekty_citlive').upsert(c)); S.add = null; S.edit = false; rozepsano = false; S.sel = { k: 'o', id }; await obnov(); render(); toast('Karta uložena'); },
  async fp() { const o = S.sel.id, n = v('p-nazev'), r = await zmensi($('p-soubor').files[0], 2400, .85), c = `${obec.id}/${o}/${crypto.randomUUID()}.jpg`; await q(sb.storage.from('plany').upload(c, r.b, { contentType: 'image/jpeg' })); await q(sb.from('plany').insert({ objekt_id: o, obec_id: obec.id, nazev: n, cesta: c, sirka: r.w, vyska: r.h })); rozepsano = false; await obnov(); render(); toast('Plán nahrán, doplňte značky'); }
};
$('panel').onsubmit = async e => { e.preventDefault(); const f = F[e.target.id], b = e.submitter; if (!f || b?.disabled) return; if (b) b.disabled = true;
  try { await f(b); } catch (x) { toast(jeSit(x) ? 'Bez signálu to teď nejde' : /expired|invalid/i.test(x.message) && e.target.id === 'fkod' ? 'Kód nesouhlasí nebo vypršel' : x.message || 'Něco se nepovedlo'); } finally { if (b) b.disabled = false; } };

/* ---------- návod ---------- */
function navod() {
  if (rozepsano || S.add || S.edit) return toast('Nejdřív prosím uložte nebo zrušte rozepsaný formulář');
  N = { i: 0, k: kroky({ role, spravce, prihlasen: !!user, jmeno: ROLE[role] }), puv: { ...S } };
  $('navod').hidden = false; krok(0);
}
function krok(d) {
  const k = N.k[N.i = Math.max(0, N.i + d)]; if (!k) return konec();
  if (k.tab || k.ucet) { S.ucet = !!k.ucet; if (k.tab) S.tab = k.tab; S.sel = S.clen = S.hledani = S.obecU = S.sdil = null; if (k.tab === 'z') S.inc = null; S.sheet = 'half'; render(); if (k.tab === 's' && online && !clenove) nactiCleny(); }
  $('np').textContent = `${N.i + 1} z ${N.k.length}`; $('nn').textContent = k.n; $('nt').textContent = k.t;
  $('nzp').hidden = !N.i; $('nda').textContent = N.i === N.k.length - 1 ? 'Hotovo' : 'Další'; $('nda').focus({ preventScroll: true });
  misto(); setTimeout(() => N && N.k[N.i] === k && misto(true), 260);
}
function misto(posun) {
  const k = N.k[N.i], e = k.cil && document.querySelector(k.cil), D = $('nd').style, K = $('nk').style;
  if (posun && e && $('panel').contains(e)) e.scrollIntoView({ block: 'center' });
  const r = e?.getBoundingClientRect(), vid = r && r.width && r.height;
  if (!vid) { Object.assign(D, { left: '50%', top: '50%', width: 0, height: 0 }); Object.assign(K, { top: '50%', bottom: 'auto', transform: 'translate(-50%,-50%)' }); return; }
  Object.assign(D, { left: r.left - 5 + 'px', top: r.top - 5 + 'px', width: r.width + 10 + 'px', height: r.height + 10 + 'px' });
  const h = $('nk').offsetHeight, dole = innerHeight - r.bottom, t = dole > h + 24 ? r.bottom + 16 : r.top > h + 24 ? r.top - h - 16 : r.top > dole ? 12 : innerHeight - h - 12;
  Object.assign(K, { top: t + 'px', bottom: 'auto', transform: 'translateX(-50%)' });
}
function konec() { const p = N.puv; N = null; $('navod').hidden = true; Object.assign(S, p); render(); if (S.sel) ukaz(); $('napoveda').focus({ preventScroll: true }); }
$('napoveda').onclick = navod; $('nda').onclick = () => krok(1); $('nzp').onclick = () => krok(-1); $('nza').onclick = konec;
addEventListener('resize', () => N && misto());
$('navod').onkeydown = e => { if (e.key === 'Escape') return konec(); if (e.key !== 'Tab') return; const b = [...$('navod').querySelectorAll('button:not([hidden])')], i = b.indexOf(document.activeElement); e.preventDefault(); b[(i + (e.shiftKey ? b.length - 1 : 1)) % b.length].focus(); };

/* ---------- start ---------- */
let rt; new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(() => map.invalidateSize({ animate: false }), 120); }).observe($('map'));
// iPhone: stránka se nesmí přiblížit místo mapy a po zavření klávesnice se musí vrátit nahoru
for (const t of ['gesturestart', 'gesturechange']) document.addEventListener(t, e => e.preventDefault());
document.addEventListener('focusout', () => setTimeout(() => { if (!/INPUT|SELECT/.test(document.activeElement?.tagName)) scrollTo(0, 0); }, 60));
$('panel').addEventListener('focusin', e => { if (/INPUT/.test(e.target.tagName) && !/file|checkbox|radio/.test(e.target.type) && innerWidth < 760 && S.sheet !== 'full' && !(S.add && S.add.lat == null)) { S.sheet = 'full'; $('sheet').dataset.s = 'full'; } });
addEventListener('online', () => obnov()); addEventListener('offline', () => { online = false; hlava(); });
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && obnov());
setInterval(() => document.visibilityState === 'visible' && navigator.onLine && obnov(), 60000);
addEventListener('hashchange', () => location.reload());
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => 0);
await zCache(); if (obec) map.setView([obec.lat, obec.lng], obec.zoom);
if (sb) { try { user = JSON.parse(localStorage.getItem('pm-user') || 'null'); } catch { /* nic */ }
  sb.auth.onAuthStateChange((_, s) => { if (s) { user = s.user; localStorage.setItem('pm-user', JSON.stringify({ id: user.id, email: user.email })); } else if (_ === 'SIGNED_OUT') { user = null; localStorage.removeItem('pm-user'); } hlava(); }); }
far(); render(); await nactiMapu(); await obnov();
