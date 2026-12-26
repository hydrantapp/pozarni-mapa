// Vypíše obce z databáze a oblast mapy pro každou z nich (použije se při nasazení).
import { URL_DB, KLIC } from '../web/config.js';
const r = await fetch(`${URL_DB}/rest/v1/obce?select=*&order=slug`, { headers: { apikey: KLIC } });
if (!r.ok) throw Error('Databáze neodpověděla: ' + r.status + ' ' + await r.text());
const obce = (await r.json()).filter(o => /^[a-z0-9-]{2,40}$/.test(o.slug)).slice(0, 200);
if (!obce.length) throw Error('V databázi není žádná obec');
for (const o of obce) {
  const b = [o.zapad ?? o.lng - .065, o.jih ?? o.lat - .05, o.vychod ?? o.lng + .065, o.sever ?? o.lat + .05].map((x, i) => Number(x) + (i < 2 ? -.03 : .03)); // přesah kvůli vodě a trasám za hranicí obce
  if (b.every(Number.isFinite)) console.log([o.slug, ...b.map(x => x.toFixed(5))].join());
}
