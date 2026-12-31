import {satellite} from './satellite.js';
﻿import {resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {weatherStore} from './weather.js';
import {latestReport,assess,locationFor,pngDate,towns,fresh} from '../src/outlook.js';
import {addDays} from '../src/model.js';

// A secondary nearest-neighbour estimate. Exclude this farm and unverified outcomes.
export function neighbours(rows,target){
  const samples=rows.filter(r=>r.prediction.crop===target.crop&&r.verified&&r.outcome!=null&&r.farmer!==target.farmer);
  if(samples.length<30||new Set(samples.map(r=>r.farmer)).size<5)return null;
  const distance=({prediction:p})=>Math.hypot((p.rain-target.rain)/50,(p.gap-target.gap)/20,
    (p.low-target.low)/5,(p.high-target.high)/5,p.stage===target.stage?0:1);
  const close=samples.sort((a,b)=>distance(a)-distance(b)).slice(0,10);
  return close.filter(x=>x.outcome).length;
}

export function createMonitor({db,data,commit,fail,fetcher}){
  db.locations ||= {};
  db.bulletins ||= [];
  db.noticeFiles ||= {};
  const visible=(b,province)=>(b.province==='all'||b.province===province)&&Date.now()-b.at<7*86400000;
  db.actions ||= [];
  db.attachments ||= {};
  let store;
  function storage(){return store ||= weatherStore(resolve(data,'outlooks'),fetcher);}
  async function query(statement,args=[]){
    const {ready,sql}=storage();
    await ready;
    return (await sql.query(statement,args)).rows;
  }
  const history=()=>query('SELECT farmer,prediction,outcome,verified FROM evaluations WHERE verified AND outcome IS NOT NULL');
  async function evaluate(id,samples){
    const farmer=db.farmers[id];
    const place=locationFor(db.locations[id],farmer.province);
    const weather=await storage().get(place);
    const crops=[],otherAreas={};
    for(const c of db.crops.filter(c=>c.farmer===id&&c.harvest>=pngDate())){
      const observation=latestReport(db.concerns,c);
      if(c.province!==farmer.province&&!otherAreas[c.province]){
        const reference=locationFor(null,c.province);
        otherAreas[c.province]={place:reference,weather:await storage().get(reference)};
      }
      const area=otherAreas[c.province]||{place,weather};
      const forecast=assess(area.weather,area.place,c,farmer,observation);
      const item={...c,forecast};
      crops.push(item);
      if(!forecast)continue;
      const prediction={...forecast,crop:c.crop,province:c.province,name:farmer.name,source:forecast.area,fetched:forecast.fetched};
      prediction.similar=neighbours(samples,{...prediction,farmer:id});
      item.similar=prediction.similar;
      await query('INSERT INTO evaluations(farmer,crop_id,day,prediction) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',
        [id,c.id,pngDate(),JSON.stringify(prediction)]);
    }
    return {id,name:farmer.name,province:farmer.province,place,weather,otherAreas,crops,reports:db.concerns.filter(c=>c.farmer===id).map(({crop,province,water,type,at})=>({crop,province,water,type,at}))};
  }
  async function farms(){
    const samples=await history(),result=[];
    const ids=[...new Set([...Object.values(db.accounts).filter(a=>a.role==='farmer').map(a=>a.id),...db.crops.filter(c=>c.harvest>=pngDate()).map(c=>c.farmer)])];
    for(let i=0;i<ids.length;i+=4)result.push(...await Promise.all(ids.slice(i,i+4).map(id=>evaluate(id,samples))));
    return result;
  }
  async function api(user,v){
    const admin=user.role==='admin',id=user.id;
    const requireRole=staff=>{if(admin!==staff)fail('Access denied',403);};
    if(v.action==='satellite'){
      requireRole(false);
      try{return {result:await satellite(locationFor(db.locations[id],db.farmers[id].province),query)};}
      catch{fail('Satellite record unavailable for last month. Try again later.',503);}
    }
    if(v.action==='location'){
      requireRole(false);
      if(v.clear)delete db.locations[id];
      else{
        const {lat,lon,soil,drainage}=v;
        if(!Number.isFinite(lat)||!Number.isFinite(lon)||lat< -12||lat>0||lon<140||lon>157||
          !['sand','loam','clay','unknown'].includes(soil)||!['poor','good','unknown'].includes(drainage))
          fail('Check your PNG coordinates and soil details.');
        db.locations[id]={lat:+lat.toFixed(2),lon:+lon.toFixed(2),soil,drainage,province:db.farmers[id].province,label:'Farm area'};
      }
      commit();return {ok:true};
    }
    if(v.action==='noticeFile'){
      const record=db.bulletins.find(b=>b.id===v.id)||(admin&&db.actions.find(n=>n.id===v.id));
      if(!record||!record.filename||(!admin&&!visible(record,db.farmers[id].province)))fail('Attachment unavailable',403);
      return {file:db.noticeFiles[record.id]};
    }
    if(v.action==='broadcast'||v.action==='intervention'){
      requireRole(true);
      if(typeof v.text!=='string'||!v.text.trim()||v.text.length>500||typeof v.province!=='string'||(!(v.action==='broadcast'&&v.province==='all')&&!Object.hasOwn(towns,v.province)))fail('Check your message and province.');
      const record={id:randomUUID(),by:user.name,province:v.province,text:v.text.trim(),at:Date.now()};
      if(v.title){
        if(typeof v.title!=='string'||v.title.length>100)fail('Invalid title');
        record.title=v.title.trim();
      }
      if(v.source){
        if(typeof v.source!=='string'||v.source.length>1000||!URL.canParse(v.source))fail('Invalid source');
        const u=new URL(v.source);
        if(u.protocol!=='https:'||u.username||u.password)fail('Enter an HTTPS link');
        record.source=u.href;
      }
      if(v.file){
        if(typeof v.file!=='string'||v.file.length>2800000)fail('Invalid attachment');
        const formats=[['application/pdf','255044462d','pdf'],['image/jpeg','ffd8ff','jpg'],['image/png','89504e470d0a1a0a','png']];
        const format=formats.find(([type])=>v.file.startsWith('data:'+type+';base64,'));
        if(!format)fail('Invalid file type');
        const bytes=Buffer.from(v.file.slice(v.file.indexOf(',')+1),'base64');
        if(bytes.length>2097152||bytes.subarray(0,format[1].length/2).toString('hex')!==format[1])fail('Invalid attachment');
        record.filename=(String(v.filename||'attachment').replace(/\.[^.]*$/,'').replace(/[^a-zA-Z0-9 _-]/g,'_').slice(0,100)||'attachment')+'.'+format[2];
      }
      if(v.action==='broadcast')db.bulletins.unshift(record);
      else{
        if(!Object.hasOwn(db.farmers,v.farmer)||db.farmers[v.farmer].province!==v.province)fail('Select a farmer.');
        db.actions.unshift({...record,farmer:v.farmer});
      }
      if(record.filename)db.noticeFiles[record.id]=v.file;
      commit();return {ok:true};
    }
    if(v.action==='outcome'||v.action==='verify'){
      requireRole(v.action==='verify');
      if(typeof v.value!=='boolean')fail('Select an outcome.');
      const condition=admin?'verified=false AND outcome IS NOT NULL':'outcome IS NULL';
      const updates=await query('UPDATE evaluations SET '+(admin?'verified=true,outcome=$4':'outcome=$4')+
        ' WHERE farmer=$1 AND crop_id=$2 AND day=$3 AND '+condition+' AND day<=$5 RETURNING day',
        [admin?v.farmer:id,v.cropId,v.day,v.value,addDays(pngDate(),-7)]);
      if(!updates.length)fail('This observation is unavailable.');
      return {ok:true};
    }
    if(v.action!=='dashboard')fail('Unknown monitoring request.');
    const due=await query(`SELECT farmer,crop_id AS "cropId",to_char(day,'YYYY-MM-DD') AS day,prediction,outcome
      FROM evaluations WHERE day<=$1 AND NOT verified AND ${admin?'outcome IS NOT NULL':'farmer=$2 AND outcome IS NULL'}
      ORDER BY day DESC LIMIT 30`,admin?[addDays(pngDate(),-7)]:[addDays(pngDate(),-7),id]);
    if(!admin){
      const farm=await evaluate(id,await history());
      return {farm,due,bulletins:db.bulletins.filter(b=>visible(b,farm.province))};
    }
    const verified=await history();
    const hits=verified.filter(r=>r.outcome===(r.prediction.level===2)).length;
    const monitored=await farms();
    return {due,farms:monitored.map(({place,weather,otherAreas,reports,...f})=>({...f,area:place.label,updated:fresh(weather)?weather.fetched:null})),
      actions:db.actions.slice(0,50),bulletins:db.bulletins.slice(0,10),hits,verified:verified.length};
  }
  let running=false;
  async function tick(){
    if(running)return;
    running=true;
    try{await farms();}catch(e){console.error('Scheduled update failed',e.message);}finally{running=false;}
  }
  return {api,tick,close:async()=>{if(store)await store.sql.close();}};
}
