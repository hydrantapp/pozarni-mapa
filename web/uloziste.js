// Data v telefonu: veřejná cache, fronta změn, mapa a zaheslovaný trezor.
const DB = new Promise((ok, no) => {
  const r = indexedDB.open('pozarni-mapa', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('data'); r.result.createObjectStore('fronta', { keyPath: 'cas' }); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const tx = async (st, mode, f) => { const db = await DB; return new Promise((ok, no) => {
  const t = db.transaction(st, mode), q = f(t.objectStore(st)); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error); }); };
export const cti = k => tx('data', 'readonly', s => s.get(k));
export const uloz = (k, v) => tx('data', 'readwrite', s => s.put(v, k));
export const smaz = k => tx('data', 'readwrite', s => s.delete(k));
export const fronta = () => tx('fronta', 'readonly', s => s.getAll());
export const doFronty = v => tx('fronta', 'readwrite', s => s.put(v));
export const zFronty = k => tx('fronta', 'readwrite', s => s.delete(k));

const klic = async (heslo, sul) => crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: sul, iterations: 600000 },
  await crypto.subtle.importKey('raw', new TextEncoder().encode(heslo), 'PBKDF2', false, ['deriveKey']),
  { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
export async function zamkni(heslo, obsah) {
  const sul = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await klic(heslo, sul), new TextEncoder().encode(JSON.stringify(obsah)));
  return { sul, iv, ct };
}
export const odemkni = async (heslo, t) => JSON.parse(new TextDecoder().decode(
  await crypto.subtle.decrypt({ name: 'AES-GCM', iv: t.iv }, await klic(heslo, t.sul), t.ct)));
