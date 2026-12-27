import urllib.request,urllib.error,sys
from playwright.sync_api import sync_playwright
B='http://localhost:8099/';down=False
def prox(route):
    global down
    if down: return route.abort('internetdisconnected')
    q=route.request;cors={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}
    if q.method=='OPTIONS': return route.fulfill(status=200,headers=cors)
    h={k:v for k,v in q.headers.items() if k in('authorization','content-type','prefer')}
    r=urllib.request.Request(q.url.replace('https://test.supabase.co/',B),data=q.post_data_buffer,headers=h,method=q.method)
    try: x=urllib.request.urlopen(r);c=x.status
    except urllib.error.HTTPError as e: x=e;c=e.code
    route.fulfill(status=c,body=x.read(),headers={**cors,'content-type':x.headers.get('content-type','application/json')})
def cek(g,js):
    for _ in range(90):
        if g.evaluate(js): return
        g.wait_for_timeout(100)
    raise Exception('cekani: '+js+' / '+g.inner_text('#stav')+' / '+g.inner_text('#toast'))
def ok(n,c):
    print('ok  ' if c else 'CHYBA',n)
    if not c: ok.bad=1
ok.bad=0
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
    def ctx(kam=True,sirka=390):
        c=b.new_context(viewport={'width':sirka,'height':780},permissions=['geolocation']+(['camera'] if kam else []),geolocation={'latitude':49.4657,'longitude':18.0906,'accuracy':8});c.route('https://test.supabase.co/**',prox);g=c.new_page();g.set_default_timeout(8000);g.on('pageerror',lambda e:print('PAGEERR',e))
        if not kam: g.add_init_script("navigator.mediaDevices.getUserMedia=()=>Promise.reject(new DOMException('x','NotAllowedError'))")
        g.add_init_script("{const m=navigator.mediaDevices,o=m.getUserMedia.bind(m);window.pr=[];m.getUserMedia=async c=>{const s=await o(c);window.pr.push(s);return s}}")
        g.goto(B);cek(g,"document.getElementById('stav').textContent.includes('Aktualiz')");g.click('#ucet');g.fill('#l-mail','f%d@x.cz'%(kam*1000+sirka));g.click('#fmail .go');g.fill('#l-kod','123456');g.click('#fkod .go');cek(g,"document.getElementById('ucet').textContent=='Účet'")
        g.click('[data-act=pridat]');g.click('[data-act=tady]');g.fill('#w-nazev','S kamerou');return g
    ziva="pr.some(s=>s.getTracks().some(t=>t.readyState=='live'))"
    g=ctx();g.screenshot(path='c0.png');g.click('[data-act=foto]');g.wait_for_selector('#kamera[data-s=zivy]');g.wait_for_timeout(300);g.screenshot(path='c1.png');g.click('#kzavri');ok('zavření vypne kameru',not g.evaluate(ziva) and g.locator('#prev img').count()==0)
    ok('rozepsaný formulář zůstal',g.input_value('#w-nazev')=='S kamerou')
    g.click('[data-act=foto]');g.wait_for_selector('#kamera[data-s=zivy]');g.wait_for_timeout(200);g.click('#kspoust');g.wait_for_selector('#kamera[data-s=hotovo]');ok('po vyfocení se kamera vypne',not g.evaluate(ziva));g.screenshot(path='c2.png');g.click('#kznovu');g.wait_for_selector('#kamera[data-s=zivy]');g.wait_for_timeout(200);g.click('#kspoust');g.click('#kpouzij');g.wait_for_selector('#prev img');ok('fotka ve formuláři',not g.is_visible('#kamera'))
    g.wait_for_timeout(300);g.screenshot(path='c3.png');g.click('#fw .go:not([type=button])');g.wait_for_selector('#foto img');cek(g,"!document.getElementById('stav').textContent.includes('Čeká')");ok('fotka odeslaná',g.evaluate("document.querySelector('#foto img').naturalWidth")>100)
    g.reload();cek(g,"document.getElementById('stav').textContent.startsWith('Aktualiz')");g.click('text=S kamerou');g.wait_for_selector('#foto img');g.wait_for_timeout(400);ok('fotka je na serveru',g.evaluate("document.querySelector('#foto img').naturalWidth")>100)
    n=ctx(False,1200);n.click('[data-act=foto]');n.wait_for_selector('#kamera[data-s=chyba]');ok('nepovolená kamera poradí','Povolte ji' in n.inner_text('#kzprava'));n.screenshot(path='c4.png');n.set_input_files('#kfile','../web/ikona-512.png');n.wait_for_selector('#prev img');ok('galerie z kamery',not n.is_visible('#kamera'));n.set_input_files('#w-foto','../web/ikona-180.png');ok('galerie z formuláře',n.locator('#prev img').count()==1)
    print('SELHALO' if ok.bad else 'VSE OK')
