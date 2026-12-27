// Kamera přímo v aplikaci. Vrátí fotku (Blob), nebo null, když ji člověk zavře.
const $ = i => document.getElementById(i);
let proud = null, beh = 0, hotovo = null, snimek = null, puvodni = null;
const vypni = () => { proud?.getTracks().forEach(t => t.stop()); proud = null; $('kvideo').srcObject = null; };
const stav = (s, zprava = '') => { $('kamera').dataset.s = s; $('kzprava').textContent = zprava; $('kspoust').disabled = s !== 'zivy'; };

async function zapni() {
  const b = ++beh; vypni(); snimek = null; $('ksvetlo').hidden = true; $('ksvetlo').setAttribute('aria-pressed', false); stav('ceka', 'Spouštím kameru…');
  if (!navigator.mediaDevices?.getUserMedia) return stav('chyba', 'Tenhle prohlížeč kameru nepustí. Vyberte fotku z galerie.');
  try {
    const p = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
    if (b !== beh || !hotovo) return p.getTracks().forEach(t => t.stop()); // mezitím zavřeno
    proud = p; const v = $('kvideo'), t = p.getVideoTracks()[0]; v.srcObject = p; await v.play();
    if (b !== beh || !hotovo) return;
    t.onended = () => proud === p && stav('chyba', 'Kamera se vypnula. Zkuste to znovu, nebo vyberte fotku z galerie.');
    $('ksvetlo').hidden = !t.getCapabilities?.().torch; stav('zivy');
  } catch (e) {
    if (b !== beh || !hotovo) return; vypni();
    stav('chyba', e.name === 'NotAllowedError' ? 'Kamera není povolená. Povolte ji v nastavení prohlížeče, nebo vyberte fotku z galerie.' : e.name === 'NotFoundError' ? 'Zařízení nemá kameru. Vyberte fotku z galerie.' : 'Kameru teď používá něco jiného, nebo nejde spustit. Vyberte fotku z galerie.');
  }
}
function konec(v) {
  if (!hotovo) return; const h = hotovo; hotovo = null; beh++; vypni(); snimek = null;
  if ($('kobraz').src) URL.revokeObjectURL($('kobraz').src); $('kobraz').removeAttribute('src'); $('kamera').hidden = true; puvodni?.isConnected && puvodni.focus({ preventScroll: true }); h(v);
}
export function vyfot() { konec(null); puvodni = document.activeElement; $('kamera').hidden = false; const p = new Promise(r => hotovo = r); $('kzavri').focus({ preventScroll: true }); zapni(); return p; }

$('kspoust').onclick = () => {
  const v = $('kvideo'), b = beh; if (!v.videoWidth) return; $('kspoust').disabled = true;
  const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0);
  c.toBlob(x => { if (b !== beh || !hotovo) return; if (!x) return stav('zivy', 'Fotka se nepovedla, zkuste to znovu.'); snimek = x; $('kobraz').src = URL.createObjectURL(x); vypni(); $('ksvetlo').hidden = true; stav('hotovo'); $('kpouzij').focus({ preventScroll: true }); }, 'image/jpeg', .92);
};
$('kpouzij').onclick = () => konec(snimek);
$('kznovu').onclick = () => { URL.revokeObjectURL($('kobraz').src); $('kobraz').removeAttribute('src'); zapni(); };
$('kzavri').onclick = () => konec(null);
$('kfile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) konec(f); };
$('ksvetlo').onclick = async () => { const b = $('ksvetlo'), z = b.getAttribute('aria-pressed') !== 'true'; try { await proud.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: z }] }); b.setAttribute('aria-pressed', z); } catch { b.hidden = true; } };
$('kamera').onkeydown = e => {
  if (e.key === 'Escape') { e.stopPropagation(); return konec(null); } if (e.key !== 'Tab') return;
  const l = [...$('kamera').querySelectorAll('button,input')].filter(x => !x.disabled && x.offsetParent), i = l.indexOf(document.activeElement); e.preventDefault(); l[(i + (e.shiftKey ? l.length - 1 : 1)) % l.length]?.focus();
};
// na pozadí se kamera vypne a po návratu znovu spustí
document.addEventListener('visibilitychange', () => { if (!hotovo || snimek) return; if (document.hidden) { beh++; vypni(); } else if ($('kamera').dataset.s !== 'chyba') zapni(); });
