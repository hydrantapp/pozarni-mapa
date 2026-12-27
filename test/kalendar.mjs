import {ted,souhrn,stavDne,posun,klic} from '../web/kalendar.js';let bad=0;const ok=(n,c)=>{if(!c)bad++;console.log(c?'ok  ':'CHYBA',n)};
const L=[{user_id:'a',jmeno:'A'},{user_id:'b',jmeno:'B'}],K=(dny,tyden=[],min=2)=>({lide:L,dny,tyden,min}),D=(h,m=0,d=28)=>new Date(2026,11,d,h,m); // 28.12.2026 pondělí
const noc={user_id:'a',den:'2026-12-28',stav:'cast',od:'18:00:00',do:'06:00:00'},jm=(k,t)=>ted(k,t).map(x=>x.user_id).join();
ok('noční směna večer',jm(K([noc]),D(19))==='a');ok('noční směna po půlnoci',jm(K([noc]),D(5,59,29))==='a');ok('v 6:00 končí',jm(K([noc]),D(6,0,29))==='');ok('odpoledne ne',jm(K([noc]),D(12))==='');
ok('další den nemůže přebije noc',jm(K([noc,{user_id:'a',den:'2026-12-29',stav:'ne'}]),D(3,0,29))==='');
ok('denní část',jm(K([{...noc,od:'08:00',do:'16:00'}]),D(15,59))==='a'&&jm(K([{...noc,od:'08:00',do:'16:00'}]),D(16))==='');
const t=[{user_id:'b',den:1,stav:'ano'}];ok('pravidelné pondělí',stavDne(K([],t),'b','2026-12-28')?.stav==='ano'&&!stavDne(K([],t),'b','2026-12-29'));ok('výjimka přebije týden',stavDne(K([{user_id:'b',den:'2026-12-28',stav:'ne'}],t),'b','2026-12-28').stav==='ne');
ok('barvy',souhrn(K([],t),'2026-12-28').b==='malo'&&souhrn(K([],t,1),'2026-12-28').b==='ok'&&souhrn(K([]),'2026-12-28').b==='nic');
ok('přelom roku a letní čas',posun('2026-12-31',1)==='2027-01-01'&&posun('2027-03-28',1)==='2027-03-29'&&posun('2026-10-25',1)==='2026-10-26'&&klic(D(0,5,1))==='2026-12-01');
process.exit(bad?1:0);
