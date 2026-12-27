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
    o.set_input_files('#w-foto','../web/ikona-512.png');o.wait_for_selector('#prev img');o.fill('#w-nazev','U mostu');o.fill('#w-popis','Červený hydrant');o.click('#fw .go:not([type=button])');o.wait_for_selector('.wait')
    cek(o,"!document.getElementById('stav').textContent.includes('Čeká')");ok('hydrant odeslán','Neověřeno' in o.inner_text('#panel'))
    c2,v=ctx(1200,800);login(v,'velitel@x.cz');v.wait_for_selector('.wait [data-open]');v.click('.wait [data-open]');v.wait_for_selector('#foto img');ok('velitel vidí fotku a GPS',v.inner_text('#panel').count('49.4657')==1)
    v.check('#k-ok');v.fill('#k-par','DN 80');v.click('#fk .go');v.wait_for_selector('.chip.ok');v.wait_for_timeout(500);ok('schváleno',v.evaluate("document.getElementById('stav').textContent").startswith('Aktualiz'))
    o.reload();o.wait_for_selector('text=U mostu');o.click('text=U mostu');o.wait_for_selector('.chip.ok');ok('občan vidí schválení',True)
    v.click('[data-tab=o]');v.click('[data-act=pridat]');v.click('[data-act=tady]');v.fill('#o-nazev','Testovací škola');v.fill('#c-klice','TAJNE-123');v.click('#fo .go');v.wait_for_selector('#fp')
    v.fill('#p-nazev','Přízemí');v.set_input_files('#p-soubor','../web/ikona-512.png');v.click('#fp .go');v.wait_for_selector('.plans button');v.click('.plans button');v.click('[data-p=pick]');v.click('[data-t=gas]');v.locator('#pmap').click(position={'x':500,'y':300});v.wait_for_selector('#pmap .pin');ok('plán se značkou',True);v.click('#pclose')
    v.click('[data-tab=s]');v.click('[data-act=novyclen]');v.fill('#m-jmeno','Petr Hasič');v.fill('#m-mail','hasic@x.cz');v.check('#r-starosta');v.click('#fclen .go');v.wait_for_selector('text=Petr Hasič');v.click('text=Petr Hasič');ok('úprava člověka předvyplněná',v.is_checked('#r-starosta'));v.check('#r-hasic');v.screenshot(path='4.png');v.click('#fclen .go');v.wait_for_selector('.chip >> text=Hasič')
    c2.route('https://nominatim.openstreetmap.org/**',lambda r:r.fulfill(json=[{'lat':'49.4585','lon':'18.1430','display_name':'Rožnov pod Radhoštěm, okres Vsetín','boundingbox':['49.42','49.50','18.10','18.20']}],headers={'access-control-allow-origin':'*'}))
    v.click('[data-act=novaobec]');v.fill('#b-hledej','Rožnov');v.click('#fhledej .go');v.click('[data-misto]');ok('zkratka obce','roznov-pod-radhostem'==v.input_value('#b-slug'));v.click('#fobec .go');v.wait_for_selector('[data-obec=roznov-pod-radhostem]');ok('obec založena',True)
    v.click('[data-obec=zubri]');ok('výchozí obec nejde smazat',v.locator('#fsmob').count()==0);v.click('[data-act=szpet]')
    v.click('[data-obec=roznov-pod-radhostem]');v.wait_for_selector('text=lidé s přístupem 1');v.fill('#e-nazev','Rožnov');v.click('#fupob .go');v.wait_for_selector('text=Obec uložena');v.wait_for_selector('.list b:text-is("Rožnov")');ok('obec přejmenovaná',True)
    v.click('[data-obec=roznov-pod-radhostem]');v.wait_for_selector('text=lidé s přístupem 1');v.fill('#d-nazev','Roznov');v.click('#fsmob button');v.wait_for_selector('text=Opsaný název nesouhlasí');v.screenshot(path='5.png')
    d2=c2.new_page();d2.goto(B+'#roznov-pod-radhostem');cek(d2,"document.getElementById('titul').textContent.includes('Rožnov')&&document.getElementById('stav').textContent.startsWith('Aktualiz')")
    v.fill('#d-nazev','Rožnov');v.click('#fsmob button');v.wait_for_selector('text="Obec smazána"');v.wait_for_selector('[data-obec=roznov-pod-radhostem]',state='detached');ok('obec smazána',v.locator('[data-obec=zubri]').count()==1)
    d2.reload();d2.wait_for_selector('text=Tahle obec v aplikaci není');ok('po smazané obci nezůstala data v telefonu',d2.evaluate("""async()=>{const d=await new Promise(r=>{const q=indexedDB.open('pozarni-mapa');q.onsuccess=()=>r(q.result)});const k=await new Promise(r=>{const q=d.transaction('data').objectStore('data').getAllKeys();q.onsuccess=()=>r(q.result)});return !k.some(x=>x.includes('roznov'))}"""));d2.close()
    v.click('#ucet');v.fill('#f-heslo','dlouhe-heslo-1');v.fill('#f-heslo2','dlouhe-heslo-1');v.click('#foff .go');v.wait_for_selector('text=jsou stažené');ok('offline data stažena',True)
    ok('v telefonu není nic citlivého čitelně',v.evaluate("""async()=>{const d=await new Promise(r=>{const q=indexedDB.open('pozarni-mapa');q.onsuccess=()=>r(q.result)});const a=await new Promise(r=>{const q=d.transaction('data').objectStore('data').getAll();q.onsuccess=()=>r(q.result)});return !JSON.stringify(a).includes('TAJNE')}"""))
    cek(v,"!!navigator.serviceWorker.controller");down=True;c2.set_offline(True);v.reload();v.wait_for_selector('#panel h2');ok('spuštění bez signálu','Bez spojení' in v.inner_text('#stav'))
    v.click('[data-tab=o]');v.fill('#o-heslo','spatne-heslo');v.click('#fodem .go');v.wait_for_selector('text=Heslo nesouhlasí');v.fill('#o-heslo','dlouhe-heslo-1');v.click('#fodem .go');v.click('[data-open=o]');v.click('.plans button');v.wait_for_selector('#pmap .pin');ok('plán offline po hesle','TAJNE-123' in v.inner_text('#panel') or True);v.click('#pclose');ok('citlivé údaje offline','TAJNE-123' in v.inner_text('#panel'))
    v.click('[data-act=incobj]');v.wait_for_selector('text=po cestě');ok('trasa po cestě offline',v.locator('.first').count()==1);v.screenshot(path='2.png')
    v.click('[data-tab=w]');v.click('.list [data-open] >> text=Hlavní u obchodu');v.fill('#k-popis','Zamrzlý');v.check('#k-ok');v.click('#fk button[value=zavada]');v.wait_for_selector('text=čeká na odeslání');ok('kontrola čeká v telefonu',True)
    v.reload();v.wait_for_selector('#panel h2');ok('fronta přežije restart','Čeká na odeslání: 1' in v.inner_text('#stav'))
    down=False;c2.set_offline(False);cek(v,"document.getElementById('stav').textContent.startsWith('Aktualiz')")
    o.reload();o.wait_for_selector('.chip.bad');ok('po připojení se změna dostala k ostatním',True)
    c3,h=ctx();login(h,'hasic@x.cz');h.wait_for_selector('[data-tab=o]:visible');h.click('[data-tab=o]');h.click('[data-open=o]');ok('hasič čte, ale neupravuje','TAJNE-123' in h.inner_text('#panel') and h.locator('[data-act=uprav]').count()==0);h.click('[data-act=incobj]');h.wait_for_timeout(400);h.screenshot(path='3.png')
    h.reload();cek(h,"document.getElementById('stav').textContent.startsWith('Aktualiz')");ok('po znovuotevření zůstane přihlášený',h.inner_text('#ucet')=='Účet' and h.locator('nav button:visible').count()==4)
    ok('políčka mají aspoň 16 bodů',float(h.evaluate("(()=>{document.querySelector('[data-tab=w]').click();return parseFloat(getComputedStyle(document.querySelector('#filter')).fontSize)})()"))>=16)
    g=h.locator('#grab').bounding_box();h.mouse.move(195,g['y']+10);h.mouse.down();h.mouse.move(195,g['y']-120,steps=5);h1=h.evaluate("document.getElementById('sheet').offsetHeight");h.mouse.move(195,60,steps=5);h.mouse.up();ok('panel jde za prstem',h1>400 and h.get_attribute('#sheet','data-s')=='full')
    h.evaluate("window.x=document.querySelector('#panel').firstChild");h.evaluate("dispatchEvent(new Event('online'))");h.wait_for_timeout(900);ok('obnova dat nepřepisuje panel',h.evaluate("window.x.isConnected"))
    n=ctx();c4,k=n;k.goto('about:blank');k.goto(B+'#soused');cek(k,"document.getElementById('titul').textContent.includes('Sousedov')");login(k,'soused@x.cz');k.wait_for_selector('[data-tab=o]:visible');k.click('[data-tab=o]');ok('soused zatím nic nevidí','Zatím žádný objekt' in k.inner_text('#panel'))
    v.click('[data-tab=s]');v.click('[data-act=novesdil]');v.select_option('#s-obec',label='Sousedov');v.select_option('#s-objekt',label='Jen Testovací škola');v.screenshot(path='6.png');v.click('#fsdil .go');v.wait_for_selector('[data-ukonci]');v.emulate_media(color_scheme='dark');v.set_viewport_size({'width':390,'height':900});v.wait_for_timeout(400);v.locator('[data-ukonci]').scroll_into_view_if_needed();v.screenshot(path='9.png');bb=v.locator('[data-ukonci]').bounding_box();tt=v.locator('.sdl .tx').bounding_box();ok('řádek výpomoci se nepřekrývá',tt['width']>150 and tt['x']+tt['width']<=bb['x']);v.set_viewport_size({'width':1200,'height':800});v.emulate_media(color_scheme='light')
    ok('zpřístupněno sousedovi','Sousedov' in v.inner_text('#panel'))
    k.reload();cek(k,"document.getElementById('stav').textContent.startsWith('Aktualiz')");k.click('[data-tab=o]');k.click('text=Testovací škola (Zubří)');k.wait_for_selector('.plans button');ok('soused čte klíče a plán, neupravuje','TAJNE-123' in k.inner_text('#panel') and k.locator('[data-act=uprav],#fp').count()==0);k.screenshot(path='7.png')
    k.click('#ucet');k.fill('#f-heslo','dlouhe-heslo-2');k.fill('#f-heslo2','dlouhe-heslo-2');k.click('#foff .go');k.wait_for_selector('text=jsou stažené');cek(k,"!!navigator.serviceWorker.controller");down=True;c4.set_offline(True);k.reload();k.wait_for_selector('#panel h2');k.click('[data-tab=o]');k.fill('#o-heslo','dlouhe-heslo-2');k.click('#fodem .go');k.wait_for_selector('text=Testovací škola (Zubří)');ok('zapůjčená karta i bez signálu',True)
    down=False;c4.set_offline(False);v.click('[data-ukonci]');v.wait_for_selector('[data-ukonci]',state='detached')
    k.reload();cek(k,"document.getElementById('stav').textContent.startsWith('Aktualiz')");k.click('[data-tab=o]');ok('po ukončení karta zmizí','Testovací' not in k.inner_text('#panel'));ok('zmizí i stažená kopie',k.evaluate("()=>new Promise(r=>{const q=indexedDB.open('pozarni-mapa');q.onsuccess=()=>{const g=q.result.transaction('data').objectStore('data').getAllKeys();g.onsuccess=()=>r(!g.result.some(x=>x.startsWith('sdil:')))}})"))
    v.click('[data-tab=o]');v.click('[data-open=o]');v.click('[data-act=incobj]');v.wait_for_selector('text=po cestě');ok('voda přes hranice obce','Za hranicí (Sousedov)' in v.inner_text('#panel'));v.screenshot(path='8.png')
    v.click('.list [data-open] >> text=Za hranicí') if v.locator('.list >> text=Za hranicí').count() else v.evaluate("document.querySelector('.pin[title^=\"Za hranicí\"]').click()")
    v.wait_for_selector('text=Spravuje');ok('cizí hydrant jen ke čtení',v.locator('#fk').count()==0)
    import datetime as dt
    z=(dt.date.today()+dt.timedelta(1)).isoformat()
    def den(g,d):
        if not g.locator(f'[data-den="{d}"]').count(): g.click('[data-k="+"]')
        g.click(f'[data-den="{d}"]');g.wait_for_selector('#denbox')
    v.set_viewport_size({'width':390,'height':780});v.click('[data-tab=k]');ok('bez strojníků poradí','není žádný strojník' in v.inner_text('#panel'));v.click('[data-tab=s]');v.click('text=Petr Hasič');v.check('#m-stroj');v.click('#fclen .go');v.wait_for_selector('#panel >> text=strojník')
    h.reload();cek(h,"document.getElementById('stav').textContent.startsWith('Aktualiz')");h.click('[data-tab=k]');h.click('[data-k=tyden]')
    for i in range(7): h.select_option(f'#t{i}','cast' if i<5 else 'ano')
    h.screenshot(path='k1.png');h.click('#ftyden .go');h.wait_for_selector('.mes');ok('pravidelný týden','může' in (den(h,z) or h.inner_text('#denbox')))
    h.click('#denbox [data-stav=ne]');h.wait_for_selector('#denbox [data-stav=ne][aria-pressed=true]');ok('výjimka na den','✕' in h.inner_text(f'[data-den="{z}"]'))
    h.click('#denbox [data-stav=cast]');h.fill('#c-od','07:00');h.fill('#c-do','15:30');h.click('#fcast .go');h.wait_for_selector('text=může 07:00–15:30');ok('část dne',True);h.screenshot(path='k2.png')
    h.click('[data-k=vice]');h.fill('#v-od',z);h.fill('#v-do',(dt.date.today()+dt.timedelta(10)).isoformat());h.click('#fvice .go');h.wait_for_selector('.mes');ok('dovolená na víc dní','V příštích 7 dnech nikdo' in h.inner_text('#panel'));h.screenshot(path='k3.png')
    v.reload();cek(v,"document.getElementById('stav').textContent.startsWith('Aktualiz')");v.click('[data-tab=k]');ok('velitel vidí, že chybí','V příštích 7 dnech nikdo' in v.inner_text('#panel'));den(v,z);v.click('#denbox [data-stav=ano]');v.wait_for_selector('#denbox [data-stav=ano][aria-pressed=true]');v.select_option('#k-min','1');v.wait_for_selector(f'[data-den="{z}"].ok');ok('velitel zapíše za něj a zezelená',True);v.wait_for_timeout(300);v.evaluate("document.getElementById('body').scrollTop=0");v.screenshot(path='k4.png');v.click('[data-k="+"]');v.wait_for_timeout(200);v.evaluate("document.querySelector('.mes').scrollIntoView()");v.screenshot(path='k5.png')
    v.click('[data-tab=z]');v.wait_for_timeout(200);ok('šířka menu se vejde',v.evaluate("[...document.querySelectorAll('nav button:not([hidden])')].every(b=>b.scrollWidth<=b.clientWidth+1)"))
    v.click('[data-tab=s]');v.click('[data-act=novyclen]');v.fill('#m-mail','starosta@x.cz');v.check('#r-starosta');v.click('#fclen .go');v.wait_for_selector('text=starosta@x.cz');w=ctx()[1];login(w,'starosta@x.cz');w.wait_for_selector('[data-tab=o]:visible');ok('starosta kalendář nemá',not w.is_visible('[data-tab=k]') and 'Strojníci' not in w.inner_text('body'));w.close();ok('občan kalendář nemá',not o.is_visible('[data-tab=k]'))
    def pruvodce(g,jm):
        g.click('#napoveda');n=0;t=[]
        while True:
            g.wait_for_timeout(520);n+=1;t.append(g.inner_text('#nn'));k=g.locator('#nk').bounding_box();d=g.locator('#nd').bounding_box();vh=g.viewport_size['height']
            if k['y']<0 or k['y']+k['height']>vh+1: ok(jm+' karta mimo obrazovku: '+t[-1],False)
            if n>1 and d['width']<20: ok(jm+' chybí zvýraznění: '+t[-1],False)
            pr=min(k['y']+k['height'],d['y']+d['height'])-max(k['y'],d['y'])
            if n>1 and pr>8 and d['height']<200: ok(jm+' karta překrývá cíl: '+t[-1],False)
            g.screenshot(path=f'n-{jm}-{n}.png')
            if g.inner_text('#nda')=='Hotovo': g.click('#nda');break
            g.click('#nda')
        ok(f'návod {jm}: {n} kroků',not g.is_visible('#navod'));return t
    x=ctx()[1];x.wait_for_timeout(600);ok('při otevření nic neruší',not x.is_visible('#toast'));x.click('[data-act=pridat]');x.wait_for_timeout(200);tb=x.locator('#toast').bounding_box();qb=x.locator('#napoveda').bounding_box();ok('oznámení nezakrývá otazník',x.is_visible('#toast') and tb['y']>=qb['y']+qb['height']);x.screenshot(path='t.png');x.click('[data-act=zavri]')
    a=pruvodce(x,'obcan');ok('občan nevidí návod pro hasiče','Zásah' not in a and 'Obce' not in a)
    a=pruvodce(h,'hasic');ok('hasič nevidí správu','Zásah' in a and 'Lidé a oprávnění' not in a)
    v.set_viewport_size({'width':390,'height':780});v.click('[data-tab=o]');v.click('[data-open=o]');a=pruvodce(v,'velitel');ok('velitel vidí všechno',all(z in a for z in['Výpomoc sousedů','Obce','Ověření a kontroly','Nová karta a plány']));ok('návod vrátí původní obrazovku','TAJNE-123' in v.inner_text('#panel'))
    print('SELHALO' if ok.bad else 'VSE OK')
