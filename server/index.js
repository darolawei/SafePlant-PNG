import {createMonitor} from './monitor.js';
import {startThread,appendMessage,inbox} from './chat.js';
import http from 'node:http';
import { existsSync, readFileSync, writeFileSync, mkdirSync, renameSync, statSync } from 'node:fs';
import { resolve, dirname, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { BUNDLED, CROPS, WATER, iso } from '../src/model.js';
import { seed, applySync } from './database.js';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const dist=resolve(root,'dist');
const data=resolve(process.env.SAFEPLANT_DATA_DIR||resolve(root,'data'));
const file=resolve(data,'demo-db.json');
const today=()=>iso(new Date(Date.now()+10*36e5));
const province=p=>Object.hasOwn(BUNDLED.provinces,p);
const uid=()=>randomUUID();
const initial=()=>({...seed(today),secrets:{}});
mkdirSync(data,{recursive:true});
let db=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):initial();
db.accounts ||= {};
const staffFile=resolve(data,'staff.json');
function staffAccounts(){
  return existsSync(staffFile)?JSON.parse(readFileSync(staffFile,'utf8')):{};
}
const validEmail=email=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)&&email.length<=254;
if(process.argv[2]==='--add-advisor'){
  const email=process.argv[3]?.trim().toLowerCase()||'';
  const name=process.argv[4]?.trim();
  if(!validEmail(email)||!name||name.length>60)throw Error('Provide a valid staff email and full name.');
  const password=randomBytes(18).toString('base64url');
  const salt=randomBytes(16).toString('hex');
  const hash=(await derive(password,salt)).toString('hex');
  const staff=staffAccounts();
  if(staff[email]||db.accounts[email])throw Error('Email already registered.');
  staff[email]={id:uid(),role:'admin',name,salt,hash};
  writeFileSync(staffFile+'.tmp',JSON.stringify(staff),{mode:0o600,flag:'wx'});
  renameSync(staffFile+'.tmp',staffFile);
  console.log('Staff password (shown once): '+password);
  process.exit(0);
}
const sessions=new Map();
const attempts=new Map();
function derive(password,salt){
  return new Promise((yes,no)=>scrypt(password,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024},(e,k)=>e?no(e):yes(k)));
}
async function authenticate(req,res,register){
  const v=await body(req);
  const email=typeof v?.email==='string'?v.email.trim().toLowerCase():'';
  if(!validEmail(email)||!text(v.password,256)||v.password.length<12)
    fail('Enter a valid email and a password of 12 to 256 characters.');
  const now=Date.now();
  for(const [id,s] of sessions)if(s.until<=now)sessions.delete(id);
  for(const [id,a] of attempts)if(a.until<=now)attempts.delete(id);
  const tries=attempts.get(email)||{count:0,until:now+600000};
  attempts.set(email,tries);
  if(++tries.count>10)fail('Too many attempts. Try again in ten minutes.',429);
  let account=v.role==='admin'?staffAccounts()[email]:db.accounts[email];
  if(register){
    if(v.role!=='farmer')fail('Only farmers can register.',403);
    if(!text(v.name,60)||!v.name.trim())fail('Enter your full name.');
    if(!province(v.province))fail('Select your province.');
    const salt=randomBytes(16).toString('hex');
    const hash=(await derive(v.password,salt)).toString('hex');
    if(db.accounts[email]||staffAccounts()[email])fail('Email already registered. Please sign in.',409);
    account={id:uid(),role:'farmer',name:v.name.trim(),salt,hash};
    db.accounts[email]=account;
    db.farmers[account.id]={id:account.id,name:account.name,province:v.province,phone:'',village:'',water:'rain',litres:'',ha:''};
    commit();
  }else{
    const key=await derive(v.password,account?.salt||'unknown');
    if(!account||!timingSafeEqual(key,Buffer.from(account.hash,'hex'))||account.role!==v.role)fail('Check your email, password and selected role.',401);
  }
  attempts.delete(email);
  const token=randomBytes(32).toString('hex');
  sessions.set(token,{account,until:now+8*3600000});
  const {id,role,name}=account;
  const dashboard=role==='admin'?{db:adminData()}:{me:db.farmers[id],crops:db.crops.filter(c=>c.farmer===id)};
  return json(res,200,{token,role,name,...dashboard});
}
function commit(){
  writeFileSync(file+'.tmp',JSON.stringify(db,null,2));
  renameSync(file+'.tmp',file);
}
db.photos ||= {};
const monitor=createMonitor({db,data,commit,fail});
if(!process.env.SAFEPLANT_DATA_DIR && process.env.SAFEPLANT_WEATHER!=='off'){
  setTimeout(monitor.tick,15000).unref();
  setInterval(monitor.tick,3600000).unref();
}
db.chats ||= {};
for(const c of db.concerns)startThread(db,c,true);
commit();
function adminData(){const {secrets,accounts,chats,photos,locations,attachments,noticeFiles,actions,bulletins,...rest}=db;return rest;}
function json(res,status,value){
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
  res.end(JSON.stringify(value));
}
function fail(message,status=400){throw Object.assign(new Error(message),{status});}
async function body(req,limit=1_000_000){
  let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>limit)fail('Request too large',413);}
  try{return JSON.parse(raw||'{}');}catch{fail('Invalid JSON');}
}
const text=(v,max)=>typeof v==='string'&&v.length<=max;
const key=v=>text(v,100)&&/^[a-zA-Z0-9-]+$/.test(v);
const date=v=>text(v,10)&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v));
function validateSync(v){
  const m=v.me;
  if(!m||!key(m.id)||!province(m.province)||!Object.hasOwn(WATER,m.water)||
    !text(m.name,60)||!text(m.phone,20)||!text(m.village,60)||!Array.isArray(v.outbox)||v.outbox.length>1000) fail('Invalid farmer details');
  for(const i of v.outbox){
    const d=i.data;
    if(!d||!key(d.id)||!Object.hasOwn(CROPS,d.crop)||!province(d.province))fail('Invalid record');
    if(i.kind==='crop'){
      if(!date(d.plant)||!date(d.harvest)||d.harvest<=d.plant||!Object.hasOwn(WATER,d.water))fail('Invalid crop');
    }else if(i.kind==='concern'){
      if(d.image&&(!text(d.image,300000)||!/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(d.image)))fail('Invalid crop photo.');
      if(!date(d.at)||!['drought','water','pest','flood','frost','other'].includes(d.type)||!['ok','low','dry'].includes(d.water)||!text(d.text,500))fail('Invalid report');
    }else fail('Invalid record type');
  }
}
const types={'.png':'image/png','.webmanifest':'application/manifest+json','.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.svg':'image/svg+xml'};
const server=http.createServer(async(req,res)=>{
  try{
    const path=new URL(req.url,'http://localhost').pathname;
    if(path.startsWith('/api/')){
      if(req.headers.origin && !origins.includes(req.headers.origin))fail('Invalid origin',403);
      if(req.method==='POST'&&['/api/register','/api/login'].includes(path))return await authenticate(req,res,path==='/api/register');
      const token=req.headers.authorization?.match(/^Bearer ([a-f0-9]+)$/)?.[1];
      const session=sessions.get(token);
      if(!session||session.until<=Date.now())fail('Please sign in again.',401);
      const user=session.account;
      if(path==='/api/logout'&&req.method==='POST'){sessions.delete(token);return json(res,200,{});}
      if(path==='/api/monitor'&&req.method==='POST')return json(res,200,await monitor.api(user,await body(req,user.role==='admin'?3_000_000:1_000_000)));
      if(path==='/api/photo'&&req.method==='POST'){
        const {action,image,thread}=await body(req);
        if(action==='get'){
          const id=user.role==='farmer'?user.id:db.concerns.find(c=>c.thread===thread)?.farmer;
          if(!id)fail('Profile unavailable',403);
          return json(res,200,{image:db.photos[id]?.image||null});
        }
        if(user.role!=='farmer')fail('Farmer access required',403);
        if(action==='remove')delete db.photos[user.id];
        else if(action==='save'&&text(image,150000)&&/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(image)
          &&Buffer.from(image.split(',')[1],'base64').subarray(-2).toString('hex')==='ffd9'){
          db.photos[user.id]={image,version:uid()};
        }else fail('Invalid profile picture');
        commit();
        return json(res,200,{ok:true});
      }
      if(path==='/api/chat'&&req.method==='POST'){
        const {action,thread,message,count,clientId}=await body(req);
        if(action==='list')return json(res,200,inbox(db,user,thread));
        const c=db.concerns.find(c=>c.thread===thread);
        if(!c||(user.role!=='admin'&&c.farmer!==user.id))fail('Conversation unavailable',403);
        const chat=db.chats[thread];
        if(action==='send'){
          if(!text(message,500)||!message.trim())fail('Enter a message up to 500 characters.');
          if(clientId!==undefined&&!key(clientId))fail('Invalid message ID');
          if(!clientId||!chat.messages.some(m=>m.role===user.role&&m.clientId===clientId)){
            appendMessage(db,c,user,message.trim());
            if(clientId)chat.messages.at(-1).clientId=clientId;
          }
        }else if(action==='read'&&Number.isInteger(count)&&count>=0&&count<=chat.messages.length){
          chat.seen[user.id]=Math.max(chat.seen[user.id]||0,count);
        }else fail('Invalid chat action');
        commit();
        return json(res,200,inbox(db,user,thread));
      }
      if(path==='/api/sync'&&req.method==='POST'){
        const v=await body(req);
        if(user.role!=='farmer'||v?.me?.id!==user.id)fail('Farmer not authorized',403);
        if(v.updateProfile===false&&db.farmers[user.id])v.me=db.farmers[user.id];
        validateSync(v);
        v.me=Object.fromEntries(['id','name','phone','province','village','water','litres','ha'].map(k=>[k,v.me[k]]));
        user.name=v.me.name;
        for(const i of v.outbox){
          if(i.kind==='concern'&&i.data.image)i.photo=i.data.image;
          else delete i.photo;
          const fields=i.kind==='crop'?['id','crop','plant','harvest','province','water']:['id','crop','type','water','text','province','at'];
          i.data=Object.fromEntries(fields.map(k=>[k,i.data[k]]));
          if(i.kind==='concern')i.data.reply='';
        }
        const out=applySync(db,v,today);
        for(const c of out.concerns){
          startThread(db,c);
          const attachment=v.outbox.find(i=>i.photo&&i.data.id===c.id);
          if(attachment)db.attachments[c.thread] ||= attachment.photo;
        }
        commit();return json(res,200,{...out,me:db.farmers[user.id],crops:db.crops.filter(c=>c.farmer===user.id)});
      }
      if(user.role!=='admin')fail('Advisor access required',403);
      if(path==='/api/admin/data'&&req.method==='GET')return json(res,200,adminData());
      if(path==='/api/admin/reply'&&req.method==='POST'){
        const v=await body(req);
        const c=db.concerns.find(x=>x.id===v.id&&x.farmer===v.farmer);
        if(!c||!text(v.reply,500)||!v.reply.trim())fail('Invalid reply');
        appendMessage(db,c,user,v.reply);commit();return json(res,200,adminData());
      }
      if(path==='/api/admin/grant'&&req.method==='POST'){
        const v=await body(req);
        if(!province(v.province)||!Number.isFinite(v.amount)||v.amount<1||v.amount>db.budget-db.grants.reduce((s,g)=>s+g.amount,0)
          ||!text(v.note,200)||!v.note.trim()||!text(v.farmer,100)||(v.farmer&&db.farmers[v.farmer]?.province!==v.province))fail('Invalid grant or insufficient funds');
        db.grants.push({province:v.province,farmer:v.farmer,amount:v.amount,note:v.note,id:uid(),at:today()});commit();return json(res,200,adminData());
      }
      return json(res,404,{error:'Not found'});
    }
    if(!['GET','HEAD'].includes(req.method))return json(res,405,{error:'Method not allowed'});
    const target=resolve(dist,'.'+decodeURIComponent(path==='/'?'/index.html':path));
    if(!target.startsWith(dist+sep)||!existsSync(target)||!statSync(target).isFile())return json(res,404,{error:'Not found'});
    res.writeHead(200,{'Content-Type':types[extname(target)]||'application/octet-stream','Cache-Control':'no-cache'});
    res.end(req.method==='HEAD'?undefined:readFileSync(target));
  }catch(e){json(res,e.status||500,{error:e.status?e.message:'Server error'});if(!e.status)console.error(e);}
});
const port=Number(process.env.PORT||3000);
const origins=['http://localhost:'+port,'http://127.0.0.1:'+port];
if(process.env.SAFEPLANT_ORIGIN){
  const origin=new URL(process.env.SAFEPLANT_ORIGIN);
  if(origin.protocol!=='https:')throw Error('Use an HTTPS origin for remote installations');
  origins.push(origin.origin);
}
server.listen(port,process.env.HOST||'0.0.0.0',()=>console.log('SafePlant PNG listening on '+port));
