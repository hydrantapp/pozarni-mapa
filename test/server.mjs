// Zkušební náhrada Supabase nad PGlite: stejné schéma, stejná práva.
import {PGlite} from '@electric-sql/pglite';import fs from 'fs';import http from 'http';import path from 'path';import crypto from 'crypto';
const db=new PGlite(),src=fs.readFileSync('prava.mjs','utf8');await db.exec(src.match(/await db\.exec\(`(create role anon[\s\S]*?)`\);/)[1]);
await db.exec(fs.readFileSync('../supabase/01_schema.sql','utf8'));await db.exec(fs.readFileSync('../supabase/02_zubri.sql','utf8').replace('VAS-EMAIL@example.cz','velitel@x.cz'));
await db.exec(`insert into voda(obec_id,nazev,lat,lng,stav,parametry,kontrola) select id,'Hlavní u obchodu',49.464289,18.092401,'schvaleno','nadzemní, DN 100',now() from obce`);
const files=new Map(),b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');let lock=Promise.resolve();
const run=(uid,q,p=[])=>lock=lock.catch(()=>0).then(async()=>{await db.exec(`select set_config('t.uid','${uid||''}',false);set role ${uid?'authenticated':'anon'}`);try{return(await db.query(q,p)).rows}finally{await db.exec('reset role')}});
const id=s=>{if(!/^\w+$/.test(s))throw Error('id');return '"'+s+'"'};
http.createServer(async(q,r)=>{const u=new URL(q.url,'http://x'),p=u.pathname,ch=[];for await(const c of q)ch.push(c);const raw=Buffer.concat(ch);const out=(c,o)=>{r.writeHead(c,{'content-type':'application/json'});r.end(o===undefined?'':JSON.stringify(o))};
 if(!/^\/(rest|auth|storage)\/v1/.test(p)){let f=path.join('../web',p=='/'?'index.html':p);if(p=='/mapa/zubri.pmtiles')f='fx.pmtiles';if(!fs.existsSync(f))return out(404,{});let d=fs.readFileSync(f);if(p=='/config.js')d=`export const URL_DB='https://test.supabase.co',KLIC='sb_publishable_x',OBEC='zubri';`;
  const h={'content-type':{js:'text/javascript',css:'text/css',html:'text/html',svg:'image/svg+xml',png:'image/png',woff2:'font/woff2',webmanifest:'application/json'}[f.split('.').pop()]||'application/octet-stream'};const m=/bytes=(\d+)-(\d+)/.exec(q.headers.range||'');if(m){const e=Math.min(+m[2],d.length-1);h['content-range']=`bytes ${m[1]}-${e}/${d.length}`;r.writeHead(206,h);return r.end(d.subarray(+m[1],e+1))}r.writeHead(200,h);return r.end(q.method=='HEAD'?'':d)}
 let uid=null;const t=(q.headers.authorization||'').split('.')[1];if(t)try{uid=JSON.parse(Buffer.from(t,'base64url')).sub}catch{}
 try{const body=raw.length&&/json/.test(q.headers['content-type']||'')?JSON.parse(raw):null;
 if(p.endsWith('/otp'))return out(200,{});
 if(p.endsWith('/verify')){if(body.token!='123456')return out(403,{code:'otp_expired',msg:'Token has expired or is invalid'});let x=(await db.query('select id from auth.users where email=$1',[body.email])).rows[0]?.id;if(!x){x=crypto.randomUUID();await db.query('insert into auth.users values($1,$2,now())',[x,body.email])}const exp=Math.floor(Date.now()/1000)+3600;return out(200,{access_token:`${b64({alg:'HS256',typ:'JWT'})}.${b64({sub:x,exp,role:'authenticated'})}.x`,token_type:'bearer',expires_in:3600,expires_at:exp,refresh_token:'r',user:{id:x,email:body.email,aud:'authenticated',app_metadata:{},user_metadata:{},created_at:''}})}
 if(p.endsWith('/logout'))return out(204);
 if(p.startsWith('/storage')){const s=decodeURIComponent(p.replace('/storage/v1/object/',''));
  if(s.startsWith('sign/')){const[,b,...n]=s.split('/');if(body.paths){const ok=(await run(uid,'select name from storage.objects where bucket_id=$1',[b])).map(x=>x.name);return out(200,body.paths.map(x=>ok.includes(x)?{path:x,signedURL:`/object/obr/${b}/${x}?token=1`,error:null}:{path:x,error:'x',signedURL:null}))}
   const ok=await run(uid,'select 1 from storage.objects where bucket_id=$1 and name=$2',[b,n.join('/')]);return ok.length&&q.method=='POST'?out(200,{signedURL:`/object/obr/${s.slice(5)}?token=1`}):out(400,{message:'not found',statusCode:'404',error:'x'})}
  if(q.method=='GET'){const k=s.replace(/^(obr|authenticated)\//,'');const f=files.get(k);if(!f)return out(404,{message:'nic'});if(!s.startsWith('obr/')){const[b,...n]=k.split('/');if(!(await run(uid,'select 1 from storage.objects where bucket_id=$1 and name=$2',[b,n.join('/')])).length)return out(400,{message:'zakázáno'})}r.writeHead(200,{'content-type':'image/jpeg'});return r.end(f)}
  if(q.method=='POST'){const[b,...n]=s.split('/');await run(uid,'insert into storage.objects(bucket_id,name) values($1,$2)',[b,n.join('/')]);const i=raw.indexOf(Buffer.from([0xff,0xd8]));files.set(s,raw.subarray(i));return out(200,{Id:'1',Key:s,path:s})}return out(200,[])}
 const n=p.replace('/rest/v1/','');
 if(n.startsWith('rpc/')){const k=Object.keys(body||{});const x=await run(uid,`select * from ${id(n.slice(4))}(${k.map((a,i)=>`${id(a)}=>$${i+1}`)})`,Object.values(body||{}));return out(200,x)}
 const wh=[],a=[];for(const[k,v]of u.searchParams)if(v.startsWith('eq.')){a.push(v.slice(3));wh.push(`${id(k)}=$${a.length}`)}const W=wh.length?' where '+wh.join(' and '):'',sel=u.searchParams.get('select'),cols=sel?(sel=='*'?'*':sel.split(',').map(id).join()):null;
 const val=v=>v&&typeof v=='object'?JSON.stringify(v):v;
 if(q.method=='GET'){const o=u.searchParams.get('order');return out(200,await run(uid,`select ${cols} from ${id(n)}${W}${o?' order by '+o.split(',').map(x=>id(x.split('.')[0])):''} limit ${+(u.searchParams.get('limit')||1000)} offset ${+(u.searchParams.get('offset')||0)}`,a))}
 if(q.method=='POST'){const k=Object.keys(body);const up=/merge-duplicates/.test(q.headers.prefer||'')?` on conflict(objekt_id) do update set ${k.map(c=>`${id(c)}=excluded.${id(c)}`)}`:'';await run(uid,`insert into ${id(n)}(${k.map(id)}) values(${k.map((_,i)=>'$'+(i+1))})${up}`,k.map(c=>val(body[c])));return out(201)}
 if(q.method=='PATCH'){const k=Object.keys(body);const x=await run(uid,`update ${id(n)} set ${k.map((c,i)=>`${id(c)}=$${a.length+i+1}`)}${W}${cols?' returning '+cols:''}`,[...a,...k.map(c=>val(body[c]))]);return cols?out(200,x):out(204)}
 if(q.method=='DELETE'){const x=await run(uid,`delete from ${id(n)}${W}${cols?' returning '+cols:''}`,a);return cols?out(200,x):out(204)}
 }catch(e){console.log(q.method,p,e.message);out(e.code=='42501'?403:400,{code:e.code||'x',message:e.message})}
}).listen(8099,()=>console.log('bezi'));
