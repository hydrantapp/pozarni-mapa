import {trasy} from '../web/trasa.js';
let bad=0;const ok=(n,c,x='')=>{if(!c)bad++;console.log(c?'ok  ':'CHYBA',n,x)};
const N=2**15,E=4096,tx=18030,ty=11200,lat=y=>Math.atan(Math.sinh(Math.PI*(1-2*(ty+y/E)/N)))*180/Math.PI,lng=x=>(tx+x/E)/N*360-180;
const P=(x,y)=>({lat:lat(y),lng:lng(x)}),m=40075016.686*Math.cos(lat(2000)*Math.PI/180)/N/E;
const R=(props,...g)=>({geomType:2,props:{kind:'minor_road',...props},geom:g.map(l=>l.map(([x,y])=>({x,y})))});
const svet=t=>async c=>new Map([['roads',t[(c.x-tx)+','+(c.y-ty)]||[]]]);const bl=(a,b,t=12)=>Math.abs(a-b)<t;
// T křižovatka bez společného vrcholu, vodní zdroj za rohem
let r=await trasy(svet({'0,0':[R({},[[200,2000],[3900,2000]]),R({},[[2000,2002],[2000,600]])]}),P(500,2000),[P(2000,800)]);
ok('křižovatka T',r?.[0]&&bl(r[0].d,2700*m),Math.round(r?.[0]?.d)+' m');
// křížení v úrovni bez vrcholů
r=await trasy(svet({'0,0':[R({},[[200,2000],[3900,2000]]),R({},[[2000,3500],[2000,600]])]}),P(500,2000),[P(2000,800)]);ok('křížení v úrovni',bl(r[0].d,2700*m));
// most nad silnicí se nesmí propojit
r=await trasy(svet({'0,0':[R({},[[200,2000],[3900,2000]]),R({is_bridge:true},[[2000,2400],[2000,1600]]),R({},[[2000,1600],[2000,600]]),R({},[[2000,2400],[2000,3500]])]}),P(500,2000),[P(2000,800)]);ok('pod mostem se neodbočí',r[0]===null);
// přechod mezi dlaždicemi
r=await trasy(svet({'0,0':[R({},[[500,2000],[4160,2000]])],'1,0':[R({},[[-64,2001],[1500,2001]])]}),P(600,2000),[P(4096+1400,2000)]);ok('přes hranu dlaždic',bl(r[0].d,4896*m));
// pěšina a železnice se nepoužijí
r=await trasy(svet({'0,0':[R({},[[500,2000],[1500,2000]]),R({kind:'path',kind_detail:'footway'},[[1500,2000],[3500,2000]]),R({kind:'rail'},[[1500,2000],[3500,2000]]),R({},[[3500,2000],[3900,2000]])]}),P(600,2000),[P(3800,2000)]);ok('pěšina a koleje ne',r[0]===null);
// bez silnic
ok('bez mapy vrátí nic',await trasy(svet({}),P(600,2000),[P(3800,2000)])===null);
// výkon: 40 dlaždic hustého města
const mr=[];for(let i=100;i<4096;i+=300){mr.push(R({},[[-64,i],[4160,i]]),R({},Array.from({length:30},(_,k)=>[i,-64+k*145.6])))}
const t0=Date.now();r=await trasy(async()=>new Map([['roads',mr]]),P(2000,2000),[P(2000+5*4096,2000+4*4096)]);ok('husté město',r[0]&&bl(r[0].d,9*4096*m,60),`${Date.now()-t0} ms`);
process.exit(bad?1:0);
