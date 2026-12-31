import test from 'node:test';
import assert from 'node:assert/strict';
import {assess,pngDate,locationFor,fresh} from '../src/outlook.js';
import {parseForecast} from '../server/weather.js';
import {createMonitor,neighbours} from '../server/monitor.js';
import {addDays} from '../src/model.js';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const today=pngDate();
const dry={fetched:Date.now(),previousRain:0,days:Array.from({length:7},(_,i)=>({date:addDays(today,i),rain:0,et:5,low:15,high:27}))};
const place=locationFor(null,'Western');
const crop={id:'a',province:'Western',crop:'maize',water:'rain',plant:today,harvest:addDays(today,110),farmer:'f'};
test('Weather screening rejects stale data, future crops and different locations',()=>{
  assert.equal(assess(dry,place,crop).level,2);
  assert.equal(assess(dry,place,{...crop,plant:addDays(today,7)}),null);
  assert.equal(assess(dry,locationFor(null,'Central'),crop),null);
  assert.equal(fresh(dry,dry.fetched+7*3600000),false);
  const wet={...dry,days:dry.days.map(d=>({...d,rain:50,low:1}))};
  assert.deepEqual(assess(wet,place,crop).risks,['frost','wet']);
  assert.throws(()=>parseForecast({daily:{time:[]}},null));
});
test('Similarity estimates need verified evidence from other farms',()=>{
  const target={crop:'maize',farmer:'f',...assess(dry,place,crop)};
  const rows=Array.from({length:30},(_,i)=>({prediction:target,farmer:'farm'+i,verified:true,outcome:true}));
  assert.equal(neighbours(rows,target),10);
  assert.equal(neighbours(rows.slice(1),target),null);
});
test('Forecast cache, farmer access, broadcasts and field checks',async()=>{
  const data=await mkdtemp(join(tmpdir(),'safeplant-monitor-'));
  const farmer={id:'f',name:'Farmer',province:'Western',role:'farmer'},admin={role:'admin',name:'Advisor'};
  const db={farmers:{f:farmer},accounts:{f:farmer},crops:[crop],concerns:[]};
  let count=0;
  const monitor=createMonitor({db,data,commit(){},fail(msg){throw Error(msg)},fetcher:async()=>{count++;return dry;}});
  const request=(user,action,params)=>monitor.api(user,{action,...params});
  try{
    await assert.rejects(request(farmer,'broadcast'));
    await assert.rejects(request(admin,'location'));
    await assert.rejects(request(farmer,'location',{lat:45,lon:12}));
    await request(farmer,'location',{lat:-9.123,lon:143.567,soil:'sand',drainage:'good'});
    await request(admin,'broadcast',{province:'Western',text:'Weather update'});
    const data=await request(farmer,'dashboard');
    assert.equal(data.bulletins.length,1);
    assert.equal(data.farm.place.lat,-9.12);
    assert.equal(data.farm.crops[0].forecast.level,2);
    const desk=await request(admin,'dashboard');
    assert.equal(desk.farms[0].place,undefined);
    assert.equal(count,1);
    const file='data:application/pdf;base64,'+Buffer.from('%PDF-1.7').toString('base64');
    const notice={province:'all',title:'Shared notice',text:'Test notice',source:'https://dal.gov.pg/',file,filename:'bulletin.pdf'};
    await assert.rejects(request(admin,'broadcast',{...notice,source:'javascript:bad'}));
    await assert.rejects(request(admin,'broadcast',{...notice,file:'data:text/html;base64,abcd'}));
    await request(admin,'broadcast',notice);
    await request(admin,'intervention',{...notice,province:'Western',farmer:'f',text:'Private'});
    const other={...farmer,id:'other',province:'Central'};
    db.farmers.other=other;
    const publicList=(await request(other,'dashboard')).bulletins;
    assert.equal(publicList.length,1);
    assert.equal((await request(farmer,'dashboard')).bulletins.length,2);
    assert.equal(publicList[0].title,notice.title);
    assert.equal((await request(other,'noticeFile',{id:publicList[0].id})).file,file);
    await assert.rejects(request(farmer,'noticeFile',{id:db.actions[0].id}));
    assert.equal((await request(admin,'noticeFile',{id:db.actions[0].id})).file,file);
    db.bulletins[0].at=0;
    await assert.rejects(request(other,'noticeFile',{id:publicList[0].id}));
    await assert.rejects(request(farmer,'outcome',{day:today,cropId:'a',value:false}));
  }finally{await monitor.close();await rm(data,{recursive:true,force:true});}
});

import {answerQuestion,classify} from '../src/assistant.js';
test('Assistant grounds bilingual responses in forecasts and declines unrelated requests',()=>{
  assert.equal(classify('Can I plant kaukau now?'),'plant');
  assert.equal(classify('Mi ken planim kaukau nau?'),'plant');
  const farm={weather:dry,place,province:'Western',crops:[]};
  assert.match(answerQuestion('water stress','maize',farm,{water:'rain'},false),/shortfall/);
  assert.match(answerQuestion('spray for insects','maize',farm,{},false),/advisor/);
  assert.match(answerQuestion('Can I plant next week?','maize',farm,{},false),/seven days/);
});

import {liveCheck,plantingLight,latestReport} from '../src/outlook.js';
import {CROPS} from '../src/model.js';
test('All crops honour current hazards, missing forecasts, and report expiry',()=>{
  const me={id:'f',province:'Western'};
  for(const key of Object.keys(CROPS)){
    const q={...crop,crop:key};
    const farm={...me,place,weather:{...dry,days:dry.days.map(d=>({...d,rain:5}))}};
    const report={farmer:'f',crop:key,province:'Western',water:'dry',at:today};
    const clear=liveCheck(farm,q,me);
    assert.equal(plantingLight('green',clear),'green',key);
    assert.equal(plantingLight('red',clear),'red');
    assert.equal(plantingLight('green',null),'yellow');
    assert.equal(plantingLight('green',liveCheck(farm,q,me,[report])),'red');
    assert.equal(plantingLight('green',liveCheck(farm,q,me,[{...report,at:addDays(today,-4)}])),'green');
    assert.equal(plantingLight('green',liveCheck(farm,q,me,[report,{...report,water:'ok'}])),'green');
    assert.equal(latestReport([{...report,farmer:'someone-else'}],q),null);
    const wet={...farm,weather:{...dry,days:dry.days.map(d=>({...d,rain:41}))}};
    assert.equal(plantingLight('green',liveCheck(wet,q,me)),'red');
  }
});
