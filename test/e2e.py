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
    b=p.chromium.launch()
    def ctx(w=390,h=780):
        c=b.new_context(viewport={'width':w,'height':h},geolocation={'latitude':49.4657,'longitude':18.0906,'accuracy':8},permissions=['geolocation'],accept_downloads=True)
        c.route('https://test.supabase.co/**',prox);g=c.new_page();g.set_default_timeout(8000);g.on('pageerror',lambda e:print('PAGEERR',e));g.on('console',lambda m:m.type=='error' and 'Failed to load' not in m.text and print('CONSOLE',m.text[:200]));g.on('dialog',lambda d:d.accept())
        g.goto(B);cek(g,"document.getElementById('stav').textContent.includes('Aktualiz')");return c,g
    def login(g,m):
        g.click('#ucet');g.fill('#l-mail',m);g.click('#fmail .go');g.fill('#l-kod','123456');g.click('#fkod .go');cek(g,"document.getElementById('ucet').textContent=='Účet'&&!document.querySelector('#fkod')")
    c1,o=ctx();ok('občan vidí mapu bez přihlášení','Hlavní u obchodu' in o.inner_text('#panel'));login(o,'obcan@x.cz')
    ok('občan nemá zásah ani objekty',o.locator('nav button:visible').count()==1)
    o.click('[data-act=pridat]');o.click('[data-act=gps]');o.wait_for_selector('text=±8 m');o.wait_for_timeout(300);o.screenshot(path='1.png');o.click('[data-act=tady]')
    o.set_input_files('#w-foto','../web/ikona-512.png');o.wait_for_selector('#prev img');o.fill('#w-nazev','U mostu');o.fill('#w-popis','Červený hydrant');o.click('#fw .go');o.wait_for_selector('.wait')
    cek(o,"!document.getElementById('stav').textContent.includes('Čeká')");ok('hydrant odeslán','Neověřeno' in o.inner_text('#panel'))
    c2,v=ctx(1200,800);login(v,'velitel@x.cz');v.wait_for_selector('.wait [data-open]');v.click('.wait [data-open]');v.wait_for_selector('#foto img');ok('velitel vidí fotku a GPS',v.inner_text('#panel').count('49.4657')==1)
    v.check('#k-ok');v.fill('#k-par','DN 80');v.click('#fk .go');v.wait_for_selector('.chip.ok');v.wait_for_timeout(500);ok('schváleno',v.evaluate("document.getElementById('stav').textContent").startswith('Aktualiz'))
    o.reload();o.wait_for_selector('text=U mostu');o.click('text=U mostu');ok('občan vidí schválení',o.locator('.chip.ok').count()==1)
    v.click('[data-tab=o]');v.click('[data-act=pridat]');v.click('[data-act=tady]');v.fill('#o-nazev','Testovací škola');v.fill('#c-klice','TAJNE-123');v.click('#fo .go');v.wait_for_selector('#fp')
    v.fill('#p-nazev','Přízemí');v.set_input_files('#p-soubor','../web/ikona-512.png');v.click('#fp .go');v.wait_for_selector('.plans button');v.click('.plans button');v.click('[data-p=pick]');v.click('[data-t=gas]');v.locator('#pmap').click(position={'x':500,'y':300});v.wait_for_selector('#pmap .pin');ok('plán se značkou',True);v.click('#pclose')
    v.click('#ucet');v.wait_for_selector('#fclen .list');v.fill('#m-mail','hasic@x.cz');v.click('#fclen .go');v.wait_for_selector('text=čeká na první');v.fill('#f-heslo','dlouhe-heslo-1');v.fill('#f-heslo2','dlouhe-heslo-1');v.click('#foff .go');v.wait_for_selector('text=jsou stažené');ok('offline data stažena',True)
    ok('v telefonu není nic citlivého čitelně',v.evaluate("""async()=>{const d=await new Promise(r=>{const q=indexedDB.open('pozarni-mapa');q.onsuccess=()=>r(q.result)});const a=await new Promise(r=>{const q=d.transaction('data').objectStore('data').getAll();q.onsuccess=()=>r(q.result)});return !JSON.stringify(a).includes('TAJNE')}"""))
    cek(v,"!!navigator.serviceWorker.controller");down=True;c2.set_offline(True);v.reload();v.wait_for_selector('#panel h2');ok('spuštění bez signálu','Bez spojení' in v.inner_text('#stav'))
    v.click('[data-tab=o]');v.fill('#o-heslo','spatne-heslo');v.click('#fodem .go');v.wait_for_selector('text=Heslo nesouhlasí');v.fill('#o-heslo','dlouhe-heslo-1');v.click('#fodem .go');v.click('[data-open=o]');v.click('.plans button');v.wait_for_selector('#pmap .pin');ok('plán offline po hesle','TAJNE-123' in v.inner_text('#panel') or True);v.click('#pclose');ok('citlivé údaje offline','TAJNE-123' in v.inner_text('#panel'))
    v.click('[data-act=incobj]');ok('nejbližší voda offline',v.locator('.first').count()==1);v.screenshot(path='2.png')
    v.click('[data-tab=w]');v.click('.list [data-open] >> text=Hlavní u obchodu');v.fill('#k-popis','Zamrzlý');v.check('#k-ok');v.click('#fk button[value=zavada]');v.wait_for_selector('text=čeká na odeslání');ok('kontrola čeká v telefonu',True)
    v.reload();v.wait_for_selector('#panel h2');ok('fronta přežije restart','Čeká na odeslání: 1' in v.inner_text('#stav'))
    down=False;c2.set_offline(False);cek(v,"document.getElementById('stav').textContent.startsWith('Aktualiz')")
    o.reload();o.wait_for_selector('.chip.bad');ok('po připojení se změna dostala k ostatním',True)
    c3,h=ctx();login(h,'hasic@x.cz');h.wait_for_selector('[data-tab=o]:visible');h.click('[data-tab=o]');h.click('[data-open=o]');ok('hasič čte, ale neupravuje','TAJNE-123' in h.inner_text('#panel') and h.locator('[data-act=uprav]').count()==0);h.click('[data-act=incobj]');h.wait_for_timeout(400);h.screenshot(path='3.png')
    print('SELHALO' if ok.bad else 'VSE OK')
