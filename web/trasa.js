// Trasa po silnicích a cestách počítaná v telefonu ze stažené mapy. Funguje bez signálu.
// Jednosměrky a uzavírky nezná; pěšiny a schody nepoužívá.
const Z = 15, E = 4096, N = 2 ** Z * E;
const X = lng => (lng + 180) / 360 * N, Y = lat => { const r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * N; };
const LNG = x => x / N * 360 - 180, LAT = y => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / N))) * 180 / Math.PI;
const jede = p => ['highway', 'major_road', 'minor_road'].includes(p.kind) || p.kind === 'path' && p.kind_detail === 'track';

export async function trasy(nacti, start, cile) {
  const m = 40075016.686 * Math.cos(start.lat * Math.PI / 180) / N; // metrů na jednotku
  const body = [start, ...cile].map(p => ({ x: X(p.lng), y: Y(p.lat) })), okraj = 500 / m;
  const T = v => Math.floor(v / E), xs = body.map(b => b.x), ys = body.map(b => b.y);
  const x0 = T(Math.min(...xs) - okraj), x1 = T(Math.max(...xs) + okraj), y0 = T(Math.min(...ys) - okraj), y1 = T(Math.max(...ys) + okraj);
  if ((x1 - x0 + 1) * (y1 - y0 + 1) > 150) return null;
  const dl = []; for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) dl.push(nacti({ z: Z, x, y }, E).then(v => [x, y, v.get('roads') || []]));
  const uz = [], hr = [], us = [], sit = new Map(), B = 60 / m;
  const uzel = (x, y) => (hr.push([]), uz.push([x, y]) - 1);
  const spoj = (a, b) => { const d = Math.hypot(uz[a][0] - uz[b][0], uz[a][1] - uz[b][1]) * m; hr[a].push([b, d]); hr[b].push([a, d]); };
  const bunky = (ax, ay, bx, by, f) => { for (let i = Math.floor(Math.min(ax, bx) / B); i <= Math.floor(Math.max(ax, bx) / B); i++) for (let j = Math.floor(Math.min(ay, by) / B); j <= Math.floor(Math.max(ay, by) / B); j++) f(i * 1e8 + j); };
  const kousky = [];
  for (const [tx, ty, fs] of await Promise.all(dl)) for (const f of fs) {
    if (f.geomType !== 2 || !jede(f.props)) continue;
    const most = !!(f.props.is_bridge || f.props.is_tunnel);
    for (const g of f.geom) {
      const c = g.map(p => uzel(tx * E + p.x, ty * E + p.y)); if (c.length < 2) continue;
      const li = kousky.push(c) - 1;
      for (let i = 1; i < c.length; i++) {
        const [ax, ay] = uz[c[i - 1]], [bx, by] = uz[c[i]], s = us.push({ a: c[i - 1], b: c[i], ax, ay, bx, by, li, most, d: [] }) - 1;
        bunky(ax, ay, bx, by, k => { const z = sit.get(k); z ? z.push(s) : sit.set(k, [s]); });
      }
    }
  }
  if (!us.length) return null;
  const naUsek = (s, x, y) => { const dx = s.bx - s.ax, dy = s.by - s.ay, t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (y - s.ay) * dy) / (dx * dx + dy * dy || 1))), px = s.ax + t * dx, py = s.ay + t * dy; return { t, px, py, d: Math.hypot(px - x, py - y) * m }; };
  const rozdel = (s, t, x, y) => { const u = uzel(x, y); s.d.push([t, u]); return u; };
  // napojení křižovatek: vrchol ležící na jiné cestě, a křížení v jedné úrovni
  kousky.forEach((c, li) => c.forEach((u, i) => {
    const kraj = i === 0 || i === c.length - 1, [x, y] = uz[u], r = 1.2 / m, hot = new Set();
    bunky(x - r, y - r, x + r, y + r, k => { for (const n of sit.get(k) || []) { const s = us[n]; if (hot.has(n) || s.li === li) continue; hot.add(n);
      if (s.most && !kraj) continue; const q = naUsek(s, x, y); if (q.d > 1.2) continue;
      if (s.most && q.t > 0 && q.t < 1) continue; // pod mostem ani na mostě se neodbočuje
      spoj(u, q.t === 0 ? s.a : q.t === 1 ? s.b : rozdel(s, q.t, q.px, q.py)); } });
  }));
  for (const z of sit.values()) for (let i = 0; i < z.length; i++) for (let j = i + 1; j < z.length; j++) {
    const p = us[z[i]], q = us[z[j]]; if (p.li === q.li || p.most || q.most) continue;
    const rx = p.bx - p.ax, ry = p.by - p.ay, sx = q.bx - q.ax, sy = q.by - q.ay, D = rx * sy - ry * sx; if (!D) continue;
    const t = ((q.ax - p.ax) * sy - (q.ay - p.ay) * sx) / D, w = ((q.ax - p.ax) * ry - (q.ay - p.ay) * rx) / D;
    if (t > 0 && t < 1 && w > 0 && w < 1) { const x = p.ax + t * rx, y = p.ay + t * ry; spoj(rozdel(p, t, x, y), rozdel(q, w, x, y)); }
  }
  // místo zásahu a zdroje vody se napojí na nejbližší cestu
  const nap = body.map(b => { let n = null; for (const r of [60, 300]) { const o = r / m; bunky(b.x - o, b.y - o, b.x + o, b.y + o, k => { for (const i of sit.get(k) || []) { if (us[i].most) continue; const q = naUsek(us[i], b.x, b.y); if (q.d <= r && (!n || q.d < n.d)) n = { ...q, s: us[i] }; } }); if (n) break; }
    return n && { u: rozdel(n.s, n.t, n.px, n.py), d: n.d }; });
  for (const s of us) { let p = s.a; for (const [, u] of s.d.sort((a, b) => a[0] - b[0])) { spoj(p, u); p = u; } spoj(p, s.b); }
  if (!nap[0]) return null;
  const V = new Float64Array(uz.length).fill(Infinity), P = new Int32Array(uz.length).fill(-1), H = [[0, nap[0].u]]; V[nap[0].u] = 0;
  const vloz = e => { let i = H.push(e) - 1; while (i && H[i][0] < H[i - 1 >> 1][0]) { const r = i - 1 >> 1; [H[i], H[r]] = [H[r], H[i]]; i = r; } };
  const vyjmi = () => { const v = H[0], e = H.pop(); if (H.length) { H[0] = e; let i = 0; for (;;) { let k = 2 * i + 1; if (k >= H.length) break; if (k + 1 < H.length && H[k + 1][0] < H[k][0]) k++; if (H[k][0] >= H[i][0]) break; [H[i], H[k]] = [H[k], H[i]]; i = k; } } return v; };
  while (H.length) { const [d, u] = vyjmi(); if (d > V[u]) continue; for (const [v, w] of hr[u]) if (d + w < V[v]) { V[v] = d + w; P[v] = u; vloz([V[v], v]); } }
  return cile.map((c, i) => { const n = nap[i + 1]; if (!n || V[n.u] === Infinity) return null;
    const cara = []; for (let u = n.u; u >= 0; u = P[u]) cara.push([LAT(uz[u][1]), LNG(uz[u][0])]);
    return { d: nap[0].d + V[n.u] + n.d, cara: cara.reverse() }; });
}
