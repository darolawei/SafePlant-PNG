import FarmerAlerts,{AlertToggle} from './FarmerAlerts.jsx';
import AdvisorAlerts,{NoticeList} from './AdvisorAlerts.jsx';
import {explain} from './explain.js';
import {answerQuestion} from './assistant.js';
﻿import React,{useEffect,useRef,useState} from 'react';
import {CROPS,MAP,addDays} from './model.js';
import {pngDate,riskLabels,fresh} from './outlook.js';
import './field.css';

const time=t=>new Date(t).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Pacific/Port_Moresby'});
const riskName=r=>r.risks.map(k=>riskLabels[k][0]).join(' · ');
const weatherSum=w=>Math.round(w.days.reduce((a,d)=>a+d.rain,0));
const options=list=>list.map(v=><option key={v}>{v}</option>);

export async function cropImage(file){
  if(!file?.size)return;
  if(file.size>8*1024*1024||!['image/jpeg','image/webp','image/png'].includes(file.type))throw Error('Choose a JPG, PNG or WebP up to 8 MB.');
  const b=await createImageBitmap(file);
  const canvas=document.createElement('canvas'),scale=Math.min(1,700/Math.max(b.width,b.height));
  canvas.width=Math.max(1,Math.round(b.width*scale));canvas.height=Math.max(1,Math.round(b.height*scale));
  canvas.getContext('2d').drawImage(b,0,0,canvas.width,canvas.height);
  b.close();
  const image=canvas.toDataURL('image/jpeg',.68);
  if(image.length>300000)throw Error('Please choose a smaller crop photo.');
  return image;
}

function Location({place,send}){
  const [error,setError]=useState('');
  const form=useRef();
  function locate(){
    if(!navigator.geolocation)return setError('Enter coordinates manually on this device.');
    navigator.geolocation.getCurrentPosition(({coords})=>{
      if(!form.current)return;
      form.current.elements.lat.value=coords.latitude.toFixed(2);
      form.current.elements.lon.value=coords.longitude.toFixed(2);
      setError('');
    },()=>setError('Could not get location. Enter the coordinates manually.'),{timeout:12000});
  }
  return <details className="fieldSetup">
    <summary>Farm location and soil</summary>
    <p>Use GPS at your farm or enter its coordinates. Saving shares the area rounded to 0.01° with Open-Meteo. Without a farm location we use a reference town.</p>
    <form ref={form} onSubmit={e=>{
      e.preventDefault();e.stopPropagation();
      const v=Object.fromEntries(new FormData(e.currentTarget));
      send({action:'location',...v,lat:+v.lat,lon:+v.lon});
    }}>
      <button type="button" onClick={locate}>Use my GPS</button>
      <div className="two">
        <label>Latitude<input name="lat" type="number" step="any" min="-12" max="0" required defaultValue={place.lat}/></label>
        <label>Longitude<input name="lon" type="number" step="any" min="140" max="157" required defaultValue={place.lon}/></label>
        <label>Soil<select name="soil" defaultValue={place.soil}>{options(['unknown','sand','loam','clay'])}</select></label>
        <label>Drainage<select name="drainage" defaultValue={place.drainage}>{options(['unknown','poor','good'])}</select></label>
      </div>
      <button className="primary">Save farm area</button> <button type="button" onClick={()=>send({action:'location',clear:true})}>Use town instead</button>
      {error&&<p role="alert">{error}</p>}
    </form>
  </details>;
}

function Satellite({call}){
  const [status,setStatus]=useState('');
  async function load(){
    setStatus('Loading...');
    try{
      const {result}=await call('monitor',{action:'satellite'});
      setStatus(result?result.month+' / '+result.rain+' mm of estimated rainfall':'No land pixel at this location.');
    }catch(e){setStatus(e.message);}
  }
  return <div><button className="link" disabled={status==='Loading...'} onClick={load}>Check last month&apos;s satellite rainfall</button>
    {status&&<p role="status">{status} / <a href="https://chc.ucsb.edu/data/chirps3" target="_blank" rel="noreferrer">CHIRPS v3</a></p>}</div>;
}

function Weather({weather:w,tp}){
  if(!w)return <p className="warn">No weather data available. Only historical scenarios can be shown.</p>;
  return <>
    <small>Downloaded {time(w.fetched)} PNG time · Grid elevation {w.elevation} m</small>
    {!fresh(w)?<p className="warn">Forecast expired. Reconnect to update before using this outlook.</p>:<>
      <div className="wxNumbers">
        <div><b>{weatherSum(w)} mm</b>{tp?'Ren long 7 de':'7-day rain'}</div>
        <div><b>{Math.round(w.days[0].low)}–{Math.round(w.days[0].high)}°C</b>Today</div>
        <div><b>{w.humidity==null?'–':w.humidity+'%'}</b>Humidity</div>
      </div>
      <div className="week">{w.days.map(d=><div key={d.date} title={d.date}>
        <small>{new Date(d.date).toLocaleDateString('en-GB',{weekday:'short',timeZone:'UTC'})}</small>
        <i style={{height:Math.max(2,44*d.rain/Math.max(1,...w.days.map(x=>x.rain)))}}/>
        <strong>{Math.round(d.rain)}</strong></div>)}</div>
      <small>Daily rain in mm · Previous week {w.previousRain} mm</small>
      {w.spread&&<p>Middle 80% of {w.members} GFS scenarios: <b>{w.spread.join('–')} mm</b> over seven days.</p>}
      <p className="muted">Modelled surface moisture {w.moisture==null?'unavailable':Math.round(w.moisture*100)+'% by volume (top 1 cm)'}. Local conditions may differ.</p>
    </>}
  </>;
}

function Assistant({farm,state,tp}){
  const [question,setQuestion]=useState(''),[crop,setCrop]=useState('kaukau'),[answer,setAnswer]=useState('');
  function ask(e){
    e.preventDefault();e.stopPropagation();
    const q=question.toLowerCase();
    const key=Object.keys(CROPS).find(k=>[k,CROPS[k].tp,CROPS[k].name.split(' (')[0]].some(n=>q.includes(n.toLowerCase())))||crop;
    setCrop(key);
    setAnswer(answerQuestion(q,key,farm,state.me,tp));
  }
  return <details className="fieldSetup">
    <summary>SafePlant Assistant</summary>
    <p>{tp?'Askim long ren, wara na taim bilong planim.':'Ask about planting today, rainfall or water stress. Answers use the seven-day model and local guidance rules.'}</p>
    <form onSubmit={ask}>
      <label>{tp?'Kaikai':'Crop'}<select value={crop} onChange={e=>{setCrop(e.target.value);setAnswer('');}}>{Object.entries(CROPS).map(([k,v])=><option key={k} value={k}>{tp?v.tp:v.name}</option>)}</select></label>
      <input aria-label="Question" value={question} onChange={e=>setQuestion(e.target.value)} placeholder={tp?'Mi ken planim kaukau nau?':'Can I plant maize today?'} required/>
      <button className="primary">{tp?'Askim':'Ask'}</button> <button type="button" data-act="report" data-crop={crop}>Ask an advisor</button>
    </form>
    {answer&&<p role="status">{answer}</p>}
  </details>;
}

function Guidance({r,tp,similar,crop}){
  const info=explain(crop,r,{tp});
  return <div className={'fieldRisk severity'+r.level}>
    <small>{r.area} / {time(r.fetched)} PNG</small><strong>{info.label} / {riskName(r)}</strong> · {r.stage}
    <details className="whyRisk">
      <summary>{tp?'Bilong wanem?':'Why this rating?'}</summary>
      <ul>{info.reasons.map(line=><li key={line}>{line}</li>)}</ul>
      <h3>{tp?'Samting yu ken mekim':'What to check next'}</h3>
      <ul>{info.steps.map(line=><li key={line}>{line}</li>)}</ul>
    </details>
    <small>{r.days} days · {r.rain} mm rain · {r.demand} mm estimated demand · {r.gap} mm estimated shortfall before soil reserves{r.reported?' · Includes field report':''}</small>
    {similar!=null&&<p>{similar} of 10 similar verified observations recorded stress.</p>}
  </div>;
}
function Review({due,admin,send}){
  if(!due.length)return null;
  return <details className="fieldSetup"><summary>{admin?'Review field observations':'How did your crops do?'} ({due.length})</summary>
    {due.map(d=><article key={JSON.stringify([d.day,d.cropId,d.farmer])}>
      <strong>{admin?d.prediction.name+' · ':''}{CROPS[d.prediction.crop].name}</strong>
      <p>{d.day} – {addDays(d.day,6)} · {admin?'Farmer reported '+(d.outcome?'stress':'no stress')+'. Verify with the farmer before confirming.':'Did you observe weather-related crop stress?'}</p>
      {[true,false].map(value=><button key={String(value)} onClick={()=>send({action:admin?'verify':'outcome',farmer:d.farmer,cropId:d.cropId,day:d.day,value})}>{value?'Stress observed':'No stress'}</button>)}
    </article>)}
  </details>;
}

function Advisor({data,send,call}){
  const [province,setProvince]=useState(''),[target,setTarget]=useState(''),[note,setNote]=useState('');
  const severity=f=>Math.max(-1,...f.crops.map(c=>c.forecast?.level??-1));
  const farms=data.farms.map(f=>({...f,crops:f.crops.filter(c=>!province||c.province===province)})).filter(f=>!province||f.province===province||f.crops.length).sort((a,b)=>severity(b)-severity(a));
  const score=p=>Math.max(-1,...data.farms.flatMap(f=>f.crops.filter(c=>c.province===p).map(c=>c.forecast?.level??-1)));
  function select(p){setProvince(p);setTarget('');setNote('');}
  return <>
    <p>{data.farms.filter(f=>severity(f)===2).length} farms flagged · {data.farms.filter(f=>severity(f)<0).length} without an active forecast</p>
    <svg className="fieldMap" viewBox={'-10 -10 '+(MAP.w+20)+' '+(MAP.h+20)} aria-label="Seven-day crop risk by province">
      {MAP.provinces.map(p=><path key={p.name} d={p.d} onClick={()=>select(p.name)} stroke={p.name===province?'#12251e':'#fff'} strokeWidth={p.name===province?3:1} fill={['#a0aeb4','#47946e','#e5ab35','#be4632'][score(p.name)+1]}><title>{p.name}</title></path>)}
    </svg>
    <small>Highest screened risk · Red: review · Amber: monitor · Green: lower concern · Grey: no current assessment</small>
    <label>Province<select value={province} onChange={e=>select(e.target.value)}><option value="">All provinces</option>{options([...new Set(data.farms.flatMap(f=>[f.province,...f.crops.map(c=>c.province)]))].sort())}</select></label>
    <div className="farmList">{farms.map(f=><article key={f.id}>
      <strong>{f.name}</strong> · {f.province} · {f.area}
      <small>{f.updated?'Downloaded '+time(f.updated):'Weather unavailable'}</small>
      {f.crops.map(c=><div key={c.id}><b>{CROPS[c.crop].name}</b> · {c.plant} – {c.harvest}
        {c.forecast&&Date.now()-c.forecast.fetched<21600000&&pngDate(c.forecast.fetched)===pngDate()?<Guidance crop={c.crop} r={c.forecast} similar={c.similar}/>:<p>Outside forecast coverage</p>}</div>)}
      {!f.crops.length&&<small>No active crops</small>}
    </article>)}</div>
    <details className="fieldSetup"><summary>Send a notice or record a follow-up</summary>
      {!province?<p>Choose a province above first.</p>:<form onSubmit={async e=>{
        e.preventDefault();e.stopPropagation();
        if(!target&&!window.confirm('Send this notice to all farmers in '+province+'?'))return;
        if(await send({action:target?'intervention':'broadcast',province,farmer:target,text:note}))setNote('');
      }}>
        <label>Audience<select value={target} onChange={e=>{setTarget(e.target.value);setNote('');}}>
          <option value="">All farmers in {province}</option>
          {farms.filter(f=>f.province===province).map(f=><option key={f.id} value={f.id}>Staff note for {f.name}</option>)}
        </select></label>
        <textarea aria-label="Notice or staff note" maxLength={500} value={note} required onChange={e=>setNote(e.target.value)}/>
        <button className="primary">{target?'Save internal follow-up':'Send province notice'}</button>
      </form>}
      <NoticeList call={call} items={(target?data.actions.filter(n=>n.farmer===target):data.bulletins).filter(n=>n.province===province)} farms={data.farms}/>
    </details>
    <p>High-risk flags matched {data.hits} of {data.verified} verified field outcomes. {data.verified<30?'Insufficient evidence to estimate accuracy.':''}</p>
  </>;
}

export default function FieldDesk({state,call,notify,onSnapshot}){
  const admin=state.role==='admin',tp=state.lang==='tp'&&!admin;
  const [data,setData]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(false);
  const [alerts,setAlerts]=useState(false),[read,setRead]=useState('');
  const seq=useRef(0),seen=useRef('');
  const farm=data?.farm;
  async function load(){
    const id=++seq.current;
    setLoading(true);
    try{
      const next=await call('monitor',{action:'dashboard'});
      if(seq.current===id){
        setData(next);onSnapshot(next);setError('');
      }
    }catch(e){if(seq.current===id){
      setError('Update unavailable. Check your connection.');
      setData(old=>old?{...old,offline:true}:null);
    }}
    finally{if(seq.current===id)setLoading(false);}
  }
  async function send(v){
    try{const response=await call('monitor',v);notify(response.queued?'Saved on device. Pending sync.':'Saved.');await load();return true;}
    catch(e){setError(e.message);notify(e.message);return false;}
  }
  useEffect(()=>{
    const check=()=>{if(!document.hidden||(!admin&&localStorage.getItem('sp_notify_'+state.me.id)==='yes'))load();};
    check();
    const timer=setInterval(check,60000);
    document.addEventListener('visibilitychange',check);
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',check);};
  },[state.lastSync,state.me.province]);
  const list=admin?data?.farms||[]:farm?[farm]:[];
  const notices=admin?[]:(data?.bulletins||[]).map(b=>({id:b.id,bulletin:b}));
  for(const f of list){

    for(const c of f.crops){
      if(!c.forecast?.level||Date.now()-c.forecast.fetched>=21600000||pngDate(c.forecast.fetched)!==pngDate())continue;
      notices.push({farmer:f.name,crop:c,id:[f.id,c.id,c.forecast.risks,pngDate()].join('/')});
    }
  }
  const signature=notices.map(n=>n.id).join('|');
  useEffect(()=>{
    if(signature&&signature!==seen.current){
      notify(tp?'Nupela tok lukaut':'Check your farm alerts');
      if('Notification' in window&&Notification.permission==='granted'&&localStorage.getItem('sp_notify_'+state.me.id)==='yes')
        navigator.serviceWorker?.ready.then(reg=>reg.showNotification('SafePlant PNG',{body:'New farm alerts. Open SafePlant to review.',tag:'safeplant-weather',icon:'/logo.svg'})).catch(()=>{});
    }
    seen.current=signature;
  },[signature]);

  return <div className="fieldDesk">
    <div className="row between">
      {admin?<button aria-expanded={alerts} onClick={()=>{setAlerts(!alerts);setRead(signature);}}>
        Farm alerts and notices {notices.length>0&&<b className={signature!==read?'newRisk':''}>{notices.length}</b>}
      </button>:<AlertToggle tp={tp} expanded={alerts} count={notices.length} unread={signature!==read} toggle={()=>{setAlerts(!alerts);setRead(signature);}}/>}
      <button className="link" disabled={loading} onClick={load}>{loading?'Updating...':'Refresh outlook'}</button>
    </div>
    {error&&<p role="alert">{error}</p>}
    {data?.offline&&<small>Saved outlook / Check the download date before use.</small>}
    {alerts&&admin&&data&&<AdvisorAlerts call={call} send={send} data={data} items={notices}/>}
    {alerts&&!admin&&<FarmerAlerts items={notices} call={call} tp={tp} loading={loading} ready={!!data}/>}
    {data&&<details className="card outlook" open={!admin&&state.tab==='check'}>
      <summary>{admin?'Seven-day risk monitor':(tp?'Weda bilong 7 de':'Seven-day outlook')+' · '+farm.place.label}</summary>
      {!admin&&'Notification' in window&&<button onClick={async()=>{
        const key='sp_notify_'+state.me.id;
        if(localStorage.getItem(key)==='yes'){localStorage.removeItem(key);notify('Desktop alerts off.');return;}
        if(await Notification.requestPermission()==='granted'){localStorage.setItem(key,'yes');notify('Desktop alerts on while signed in.');}
        else notify('Desktop alerts unavailable. In-app alerts remain on.');
      }}>Toggle desktop alerts</button>}
      {admin?<Advisor data={data} call={call} send={send}/>:<>
        <Weather weather={farm.weather} tp={tp}/>
        <Satellite call={call} key={JSON.stringify(farm.place)}/>
        <Location key={JSON.stringify(farm.place)} place={farm.place} send={send}/>
        {farm.crops.map(c=><article key={c.id}>
          <h3>{tp?CROPS[c.crop].tp:CROPS[c.crop].name} · {c.plant}</h3>
          {c.forecast&&Date.now()-c.forecast.fetched<21600000&&pngDate(c.forecast.fetched)===pngDate()?<Guidance crop={c.crop} r={c.forecast} tp={tp} similar={c.similar}/>:<small>Outside this location or seven-day window.</small>}
          <button data-act="report" data-crop={c.crop}>{tp?'Askim edvaisa':'Ask an advisor'}</button>
        </article>)}
        <Assistant key={farm.weather?.fetched} farm={farm} state={state} tp={tp}/>
      </>}
      <Review due={data.due} admin={admin} send={send}/>
      <p className="muted">Experimental estimates. Check local conditions and <a href="https://www.pngmet.gov.pg/public-wx/warnings/" target="_blank" rel="noreferrer">PNG weather warnings</a>. Weather by <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>.</p>
    </details>}
  </div>;
}
