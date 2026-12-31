import {farmSession} from './farmSession.js';
import Install from './Install.jsx';
import {explain} from './explain.js';
import {liveCheck,riskLabels,pngDate} from './outlook.js';
import FieldDesk,{cropImage} from './FieldDesk.jsx';
import {ProfilePhoto} from './ProfilePhoto.jsx';
import Messages from './Messages.jsx';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { template } from './template.js';
import { seasonalLimits, BUNDLED, MAP, CROPS, WATER, DAY, iso, addDays, addMonths, rainRatio, analyse, alternatives } from './model.js';
import './styles.css';
let signedIn=false,displayName='';

const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2,8);
const NOW = () => Date.now() + (state.skew||0)*DAY;
const today = () => iso(new Date(NOW() + 10*36e5));   // Port Moresby is UTC+10
const nice = s => new Date(s).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});

const PROVINCES = Object.keys(BUNDLED.provinces).sort();
const PROBLEMS = {drought:'Crops dying, no rain', water:'Drinking or garden water running out', pest:'Pests or disease', flood:'Flood or too much rain', frost:'Frost', other:'Something else'};
const WATERNOW = {ok:'Enough', low:'Running low', dry:'Dried up'};

const state = {
  role:'farmer', tab:'check', lang:'en', skew:0, offline:false,
  me:{},
  crops:[], concerns:[], grants:[], outbox:[], lastSync:Date.now(), model:null
};
const session=farmSession(state,render,toast);
const {call,save}=session;
const model = () => state.model || BUNDLED;
/* ---------- language ---------- */
const TP = {'High risk - check conditions before planting':'Bikpela hevi - sekim gaden pastaim','Lower risk':'Liklik hevi','Review before planting':'Sekim pastaim','Check my crop':'Sekim kaikai','My crops':'Gaden bilong mi','Report a problem':'Ripotim hevi','My details':'Mi yet',
 'Crop':'Kaikai','Planting date':'De bilong planim','Harvest date':'De bilong kisim','Province':'Provins','Water source':'Wara i kam long we',
 'Analyse':'Sekim nau','Lower historical risk':'Bipo hevi i liklik','Plant with care':'Planim wantaim lukaut','Higher historical risk':'Bipo hevi i bikpela',
 'Send report':'Salim ripot','Weather history says this timing usually works.':'Weda bilong bipo i tok dispela taim em i gutpela.','It can work, but it is not guaranteed.':'Em inap kamap, tasol i no sua tumas.','Choose another date for this crop.':'Makim narapela de bilong dispela kaikai.','Save details':'Sevim','Register this crop':'Putim long gaden bilong mi','Update now':'Kisim nupela save'};
const T = s => state.lang==='tp' && TP[s] ? TP[s] : s;
const currentLight=r=>r?['green','yellow','red'][r.level]:'none';
const reasons=r=>r.risks.map(k=>riskLabels[k][0]).join(', ');
function checkLive(farm,c){
  return liveCheck(farm,c,state.me,[...(farm?.reports||[]),...state.concerns]);
}

async function sync(quiet){
  if(!signedIn)return;
  if(state.role==='admin'){
    try{db=await call('admin/data');render();}catch(e){toast(e.message);}
    return;
  }
  return session.sync(quiet);
}
async function queue(kind,data,remove){
  state.outbox.push({kind,data,remove});
  const persisted=await save();
  sync(true);
  return persisted;
}
function toast(msg){ const t=$('#toast'); t.textContent=msg; t.hidden=false; clearTimeout(t._h); t._h=setTimeout(()=>t.hidden=true, 3500); }

/* ---------- shared pieces ---------- */
const opts = (obj, sel, label = v=>v.name||v) => Object.entries(obj).map(([k,v])=>`<option value="${esc(k)}" ${k===sel?'selected':''}>${esc(label(v))}</option>`).join('');
const provOpts = sel => PROVINCES.map(p=>`<option ${p===sel?'selected':''}>${esc(p)}</option>`).join('');
const cropName = c => state.lang==='tp' ? CROPS[c]?.tp : CROPS[c]?.name;
const lamp = l => `<div class="lamp" role="img" aria-label="${l} light">${['red','yellow','green'].map(c=>`<i class="${c}${c===l?' on':''}"></i>`).join('')}</div>`;
const chip = (l, text) => `<span class="chip ${l}">${esc(text)}</span>`;
function rainChart(months){
  const max = Math.max(...months.map(m=>Math.max(m.normal,m.expected)), 50);
  return `<div class="bars">${months.map(m=>`<div title="${m.label}: expected ${m.expected} mm, normal ${m.normal} mm">
    <div class="col"><b style="height:${m.expected/max*100}%"></b><s style="bottom:${m.normal/max*100}%"></s></div>
    <small>${'JFMAMJJASOND'[m.m-1]}</small></div>`).join('')}</div>
    <p class="muted">Bars: expected rain each month. Line: normal rain.</p>`;
}

/* ---------- farmer screens ---------- */
let form = null, result = null;
function newForm(){ return {crop:'kaukau', plant:today(), harvest:addDays(today(),CROPS.kaukau.days), province:state.me.province, water:state.me.water}; }

function checkScreen(farm){
  form ||= newForm();
  return `<form class="card" id="checkForm">
    <label>${T('Crop')}<select name="crop">${opts(CROPS, form.crop, v=>(state.lang==='tp'?v.tp:v.name)+' · '+v.days+' days')}</select></label>
    <div class="two"><label>${T('Planting date')}<input type="date" name="plant" value="${form.plant}" min="${addDays(today(),-30)}" max="${addDays(today(),540)}" required></label>
    <label>${T('Harvest date')}<input type="date" name="harvest" value="${form.harvest}" required></label></div>
    <div class="two"><label>${T('Province')}<select name="province">${provOpts(form.province)}</select></label>
    <label>${T('Water source')}<select name="water">${opts(WATER, form.water)}</select></label></div>
    <button class="primary big">${T('Analyse')}</button></form><div id="result">${result?resultCard(farm):''}</div>`;
}
function explanationCard(info){
  const tp=state.lang==='tp';
  const list=lines=>lines.map(line=>'<li>'+esc(line)+'</li>').join('');
  return '<div class="whyRisk"><h3>'+(tp?'Bilong wanem?':'Why this rating?')+'</h3><ul>'+list(info.reasons)+'</ul><h3>'+(tp?'Samting yu ken mekim':'What to check next')+'</h3><ul>'+list(info.steps)+'</ul></div>';
}
function predictionSources(q,r,live){
  const tp=state.lang==='tp',choose=(en,pidgin)=>tp?pidgin:en;
  const years=Object.keys(model().residual).sort();
  const low=seasonalLimits.yellow*100,high=seasonalLimits.green*100;
  const fetched=live?new Date(live.fetched).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Pacific/Port_Moresby'}):'';
  const report=live?.reportDate?nice(live.reportDate):choose('No recent report used','I no gat nupela ripot');
  return `<details class="ratingSource">
    <summary>${choose('Where did this rating come from?','Dispela mak i kam long we?')}</summary>
    <p><strong>${choose('Your inputs','Ol samting yu makim')}</strong><br>${esc(cropName(q.crop))} / ${esc(q.province)} / ${esc(WATER[q.water].name)}<br>${nice(q.plant)} - ${nice(q.harvest)}</p>
    <p><strong>${choose('Weather forecast','Weda')}</strong><br>
    ${live?`<a href="https://open-meteo.com/en/docs" target="_blank" rel="noreferrer">Open-Meteo</a> / ${esc(live.area)} / ${esc(fetched)} PNG<br>
      ${live.rain} mm / ${live.days} ${choose('days','de')} / ${live.low} - ${live.high} &deg;C<br>
      ${choose('Wettest day','Bikpela ren long wanpela de')} ${live.peak} mm / ${choose('daily warning threshold','mak bilong lukaut')} ${live.dailyLimit} mm<br>
      ${choose('Estimated crop demand','Wara kaikai i nidim')} ${live.demand} mm / ${choose('shortfall before soil reserves','wara i sot')} ${live.gap} mm`:
      choose('No matching current forecast. Green is unavailable.','Nupela ripot bilong weda i no stap.')} </p>
    <p><strong>${choose('Field report for this crop and province','Ripot bilong dispela kaikai na provins')}</strong><br>${esc(report)}</p>
    <p><strong>${choose('SafePlant seasonal model','Model bilong SafePlant')} / ${years[0]} - ${years.at(-1)}</strong><br>
    ${choose('The bundled model simulates rainfall, crop water needs and frost using provincial estimates and El Nino patterns. These are simulated seasons, not recorded harvests.','Model i yusim mak bilong ren, wara na kol bilong bipo. Dispela em mak bilong model tasol.')} </p>
    <p>${choose('SafePlant applies these experimental rules in order.','SafePlant i yusim ol dispela mak.')}</p>
    <p>${chip('red',choose('High risk','Bikpela hevi'))} ${choose('Below '+low+'% of seasons passed, or a current water shortage, heavy rain, flood or frost warning applies.','Aninit long '+low+'% o bikpela hevi long wara, ren o kol.')}</p>
    <p>${chip('yellow',choose('Warning','Lukaut'))} ${choose(low+'% to below '+high+'%, or a caution about weather, timing or missing data applies.','Long '+low+'% i go aninit long '+high+'% o i gat tok lukaut.')}</p>
    <p>${chip('green',choose('Safe to plant (estimate)','I luk gut'))} ${choose('At least '+high+'% passed, with a current forecast and no warnings.','Long '+high+'% o moa, na i no gat tok lukaut.')}</p>
  </details>`;
}
function resultCard(farm){
  const {q,r,short}=result,live=checkLive(farm,q),pct=Math.round(r.p*100);
  const info=explain(q.crop,live,{history:r,short,tp:state.lang==='tp'});
  const {light}=info;
  const summary=live?[live.area,reasons(live),live.rain+' mm / '+live.days+' days'].join(' - '):'';
  return `<section class="card verdict ${light}">
    <div class="head">${lamp(light)}<div><h2>${esc(info.name)} - ${esc(info.label)}</h2><p>${esc(info.action)}</p><small>${esc(summary)}</small></div></div>
    ${explanationCard(info)}
    <h3>Historical season simulation</h3>
    <p class="score"><strong>${Math.round(r.p*r.n)} of ${r.n}</strong> past-year weather patterns met the model criteria for a ${esc(cropName(q.crop).toLowerCase())} crop (${pct}%). This is not a harvest guarantee.</p>
    ${predictionSources(q,r,live)}
    ${rainChart(r.months)}
    ${result.alt?.date?`<p><strong>${result.alt.date.light==='green'?'Lower-risk historical window:':'Better, but not guaranteed:'}</strong> plant around ${nice(result.alt.date.plant)} (${Math.round(result.alt.date.p*100)}% good). <button class="link" data-act="useDate">Check that date</button></p>`:''}
    ${result.alt && !result.alt.date?'<p><strong>No better date found</strong> for this crop in the next 12 months. Try another crop or add a water source.</p>':''}
    ${result.alt?.crops.length?`<p><strong>Historical comparisons only:</strong> ${result.alt.crops.map(c=>chip('none', cropName(c.crop)+' '+Math.round(c.p*100)+'%')).join(' ')}</p>`:''}
    <div class="row"><button class="${light==='red'?'':'primary'}" data-act="register">${T('Register this crop')}</button>
    <button data-act="speak">Read aloud</button></div></section>`;
}
function runAnalysis(){
  const q = {...form}, days = Math.round((Date.parse(q.harvest)-Date.parse(q.plant))/DAY);
  if (!(days > 0)) return toast('Harvest date must be after the planting date.');
  if (days > 730) return toast('Harvest date is more than two years after planting.');
  const r = analyse(model(), q);
  result = {q, r, short: days < CROPS[q.crop].days*.85 ? days : 0, alt: r.light==='green' ? null : alternatives(model(), q)};
  if (result.short && r.light==='green') { r.light='yellow'; }
  render(); $('#result').scrollIntoView({behavior:'smooth', block:'start'});
}

function cropsScreen(farm){
  if (!state.crops.length) return `<section class="card"><h2>No crops registered yet</h2><p>Check a crop, then register it. The admin team can then see what is at risk.</p></section>`;
  return state.crops.map(c=>{
    const left = (Date.parse(c.harvest)-Date.parse(today()))/DAY;
    const r=checkLive(farm,c);
    const info=r&&explain(c.crop,r,{tp:state.lang==='tp'});
    return `<section class="card"><div class="row between"><h3>${esc(cropName(c.crop))}</h3>${r?chip(info.light,info.label):chip('none', c.harvest<today()?'Harvest due':'No current forecast')}</div>
      <p>Planted ${nice(c.plant)}, harvest ${nice(c.harvest)} (${left>0?left+' days left':'due now'})</p>
      ${info?explanationCard(info):''}
      <div class="row"><button data-act="report" data-crop="${c.crop}">${T('Report a problem')}</button><button class="link" data-act="removeCrop" data-id="${c.id}">Remove</button></div></section>`;
  }).join('');
}
let reportCrop = 'kaukau';
function reportScreen(){
  const list = state.concerns.slice().sort((a,b)=>b.at.localeCompare(a.at));
  const grants = state.grants.map(g=>`<p class="grant"><strong>Support approved: K${esc(g.amount.toLocaleString())}</strong><br>${esc(g.note)} · ${nice(g.at)}</p>`).join('');
  return `${grants}<form class="card" id="reportForm">
    <label>What is wrong?<select name="type">${opts(PROBLEMS,'drought')}</select></label>
    <div class="two"><label>${T('Crop')}<select name="crop">${opts(CROPS,reportCrop)}</select></label>
    <label>Water now<select name="water">${opts(WATERNOW,'low')}</select></label></div>
    <label>Tell us more<textarea name="text" rows="3" maxlength="500" placeholder="Example: creek is dry, taro leaves are yellow"></textarea></label>
    <label>Crop damage photo (optional, up to 8 MB)<input type="file" name="attachment" accept="image/jpeg,image/png,image/webp"></label>
    <button class="primary big">${T('Send report')}</button></form>
    ${list.map(c=>{const waiting=state.outbox.some(o=>o.data.id===c.id); return `<section class="card">
      <div class="row between"><h3>${esc(PROBLEMS[c.type]||c.type)}</h3>${chip(waiting?'yellow':c.reply?'green':'none', waiting?'Pending sync':c.reply?'Answered':'Sent')}</div>
      <p class="muted">${esc(cropName(c.crop)||'')} · ${nice(c.at)}</p><p>${esc(c.text)}</p>
      ${!waiting&&c.thread?`<button data-thread="${esc(c.thread)}">Chat with advisors</button>`:""}</section>`}).join('')}`;
}
function meScreen(){
  const m = state.me, s = model().skill;
  return `<form class="card" id="meForm">
    <label>Name<input name="name" value="${esc(m.name)}" maxlength="60" required></label>
    <label>Phone (optional)<input name="phone" value="${esc(m.phone)}" maxlength="20" inputmode="tel"></label>
    <div class="two"><label>${T('Province')}<select name="province">${provOpts(m.province)}</select></label>
    <label>Village<input name="village" value="${esc(m.village)}" maxlength="60"></label></div>
    <div class="two"><label>${T('Water source')}<select name="water">${opts(WATER,m.water)}</select></label>
    <label>Water used per day (litres)<input name="litres" type="number" min="0" max="1000000" value="${esc(m.litres)}"></label></div>
    <label>Garden size (hectares)<input name="ha" type="number" step="0.1" min="0" max="10000" value="${esc(m.ha)}"></label>
    <button class="primary big">${T('Save details')}</button></form>
  <section class="card"><h3>About the historical simulation</h3>
    <p>Bundled historical benchmark covering ${s.years} years. This is separate from the seven-day forecast. It flagged <strong>${s.dry_caught} of ${s.dry_years}</strong> very dry years, with ${s.false_alarms} false alarms out of ${s.alarms}.</p>
    <p class="muted">${model().satellite_provinces?`Satellite rainfall in use for ${model().satellite_provinces} provinces.`:'Province rainfall amounts are estimates in this prototype. National rainfall history and El Niño readings are real records.'} A forecast is guidance, not a promise.</p></section>`;
}

/* ---------- admin ---------- */
let db=null, layer='concerns', picked=null;
function Account(){
  const [create,setCreate]=React.useState(false);
  const [advisor,setAdvisor]=React.useState(false);
  const [error,setError]=React.useState('');
  const [busy,setBusy]=React.useState(false);
  async function submit(e){
    e.preventDefault();
    e.stopPropagation();
    const values=Object.fromEntries(new FormData(e.currentTarget));
    if(create && values.password!==values.confirm)return setError('Passwords do not match.');
    delete values.confirm;
    setBusy(true);setError('');
    try{
      const data=await session.login(values,create);
      state.role=data.role;
      signedIn=true;
      displayName=data.name;
      db=data.db;
      render();
      if(!db&&!data.offline)sync(true);
    }catch(err){setError(err.message==='offline'?'Connect to the server to register or sign in as staff.':err.message);setBusy(false);}
  }
  const label=advisor?'Advisor':'Farmer';
  function choose(next){
    if(next===advisor)return;
    setCreate(false);
    setAdvisor(next);
    setError('');
  }
  return <>
    <div className="roleChoice" role="group" aria-label="Choose your portal">
      <button disabled={busy} aria-pressed={!advisor} onClick={()=>choose(false)}>Farmer</button>
      <button disabled={busy} aria-pressed={advisor} onClick={()=>choose(true)}>Advisor</button>
    </div>
    <form key={label+create} onSubmit={submit} className="account">
    <input type="hidden" name="role" value={advisor?'admin':'farmer'}/>
    <div>
      <h2>{create?'Create a farmer account':label+' sign in'}</h2>
      <p>{advisor?'Authorised staff only. Sign in while connected.':create?'Connect to create a farmer account.':'Returning farmers can sign in offline on a previously saved device.'}</p>
    </div>
    {create && <>
      <label>Full name<input name="name" autoComplete="name" required maxLength={60}/></label>
      <label>Province<select name="province" required defaultValue=""><option value="" disabled>Select your province</option>{PROVINCES.map(p=><option key={p}>{p}</option>)}</select></label>
    </>}
    <label>Email address<input type="email" autoComplete="username" name="email" required maxLength={254}/></label>
    <label>Password<input type="password" name="password" autoComplete={create?'new-password':'current-password'} placeholder={create?'At least 12 characters':''} minLength={12} maxLength={256} required/></label>
    {create && <label>Confirm password<input type="password" name="confirm" autoComplete="new-password" required/></label>}
    {error && <div role="alert">{error}</div>}
    <button className="submitAccount" disabled={busy}>{busy?'Please wait...':create?'Create account':'Sign in as '+label.toLowerCase()}</button>
    {!advisor && <button type="button" disabled={busy} onClick={()=>{setCreate(!create);setError('')}}>{create?'Already registered? Sign in':'Create an account'}</button>}
  </form></>;
}
let refreshingReports=false;
async function reconcileReports(rows){
  if(!db||refreshingReports)return;
  const pending=new Set(rows.filter(r=>r.last.role==='farmer').map(r=>r.id));
  const current=db.concerns.filter(c=>!c.reply);
  if(current.length===pending.size&&current.every(c=>pending.has(c.thread)))return;
  refreshingReports=true;
  try{
    db=await call('admin/data');
    render(false);
  }catch(e){toast(e.message);}
  finally{refreshingReports=false;}
}
function provinceStats(snapshot){
  const s = {}; PROVINCES.forEach(p=>s[p]={open:0, crops:0, severity:-1, risk:0, litres:0, farmers:0, dryWater:0, granted:0});
  Object.values(db.farmers).forEach(f=>{ const x=s[f.province]; if(x){ x.farmers++; x.litres+=+f.litres||0; }});
  db.concerns.forEach(c=>{ const x=s[c.province]; if(x){ if(!c.reply) x.open++; if(c.water==='dry') x.dryWater++; }});
  db.crops.forEach(c=>{ const x=s[c.province]; if(!x || !CROPS[c.crop] || c.harvest<today()) return; x.crops++;
    const farm=snapshot?.farms?.find(f=>f.id===c.farmer);
    const current=farm?.crops.find(item=>item.id===c.id)?.forecast;
    c.light=currentLight(current&&Date.now()-current.fetched<21600000&&pngDate(current.fetched)===today()?current:null);
    x.severity=Math.max(x.severity,['green','yellow','red'].indexOf(c.light));
    if(c.light==='red') x.risk++; });
  db.grants.forEach(g=>{ if(s[g.province]) s[g.province].granted+=+g.amount; });
  const y=+today().slice(0,4), m=+today().slice(5,7);
  PROVINCES.forEach(p=>{ const yrs=Object.keys(model().residual);
    let t=0; for(let i=0;i<3;i++){ const mm=(m-1+i)%12+1, yy=y+(m+i>12?1:0); t+=yrs.reduce((a,an)=>a+rainRatio(model(),p,yy,mm,+an),0)/yrs.length; }
    s[p].rain=Math.round(t/3*100); });
  return s;
}
const zone = {
  concerns: x => x.open>=3?'red':x.open?'yellow':'green',
  risk:     x => ['none','green','yellow','red'][x.severity+1],
  forecast: x => x.rain<80?'red':x.rain<92?'yellow':'green'
};
const LEGEND = {concerns:['3 or more reports','1–2 reports','No reports'], risk:['High risk','Monitor','Lower risk','Unavailable'], forecast:['Under 80% of normal rain','80–91%','92% or more']};
function adminScreen(snapshot){

  const s = provinceStats(snapshot), total = k => PROVINCES.reduce((a,p)=>a+s[p][k],0);
  const spent = db.grants.reduce((a,g)=>a+ +g.amount,0);
  const ranked = PROVINCES.filter(p=>s[p].open||s[p].crops||p===picked).sort((a,b)=>s[b].open-s[a].open||s[b].risk-s[a].risk);
  picked ||= ranked[0] || 'Western';
  const x = s[picked];
  const reports = db.concerns.filter(c=>!c.reply && c.province===picked).sort((a,b)=>b.at.localeCompare(a.at));
  const crops = db.crops.filter(c=>c.province===picked && c.harvest>=today());
  return `<div class="stats">
    <div><b>${Object.keys(db.farmers).length}</b><span>farmers</span></div><div><b>${total('crops')}</b><span>crops growing</span></div>
    <div class="bad"><b>${total('risk')}</b><span>current crop flags</span></div><div class="${total('open')?'bad':''}"><b>${total('open')}</b><span>reports waiting</span></div>
    <div><b>${total('dryWater')}</b><span>water dried up</span></div><div><b>K${(db.budget-spent).toLocaleString()}</b><span>relief budget left</span></div></div>
  <div class="desk"><section class="card">
    <div class="seg">${[['concerns','Awaiting reply'],['risk','Current crop flags'],['forecast','Seasonal rain estimate']].map(([k,l])=>`<button data-act="layer" data-k="${k}" class="${layer===k?'on':''}">${l}</button>`).join('')}</div>
    <svg viewBox="-10 -10 ${MAP.w+20} ${MAP.h+20}" class="map" role="group" aria-label="Map of Papua New Guinea by province">
      ${MAP.provinces.map(p=>`<path d="${p.d}" class="${zone[layer](s[p.name])}${p.name===picked?' sel':''}" data-act="pick" data-p="${esc(p.name)}" tabindex="0"><title>${esc(p.name)}</title></path>`).join('')}
      ${MAP.provinces.filter(p=>layer==='concerns'&&s[p.name].open).map(p=>`<g class="pin"><circle cx="${p.cx}" cy="${p.cy}" r="17"/><text x="${p.cx}" y="${p.cy+6}">${s[p.name].open}</text></g>`).join('')}
    </svg>
    <p class="legend">${LEGEND[layer].map((label,i)=>chip(['red','yellow','green','none'][i],label)).join(' ')}</p>
    <label>Province<select id="pickSel">${provOpts(picked)}</select></label>
    <p class="muted">Hela and Jiwaka are inside Southern and Western Highlands on this map; pick them from the list.</p>
  </section>
  <section class="card"><h2>${esc(picked)}</h2>
    <p>${x.farmers} farmers · ${x.litres.toLocaleString()} L water used per day · ${x.crops} crops (${x.risk} at risk) · rain ${x.rain}% of normal · K${x.granted.toLocaleString()} granted</p>
    <form id="grantForm" class="grantbox"><h3>Grant funds</h3>
      <div class="two"><label>Amount (Kina)<input name="amount" type="number" min="1" max="${db.budget-spent}" required></label>
      <label>For<select name="farmer"><option value="">All farmers in ${esc(picked)}</option>${Object.values(db.farmers).filter(f=>f.province===picked).map(f=>`<option value="${esc(f.id)}">${esc(f.name)}</option>`).join('')}</select></label></div>
      <label>Purpose<input name="note" maxlength="200" required placeholder="Water tanks and drought-tolerant cuttings"></label>
      <button class="primary">Approve grant</button></form>
    <h3>Awaiting reply</h3>${reports.length?reports.map(c=>{const f=db.farmers[c.farmer]||{}; return `<article>
      <div class="row between"><strong>${esc(f.name||'Unnamed farmer')}</strong>${chip(c.water==='dry'?'red':c.water==='low'?'yellow':'green','Water: '+(WATERNOW[c.water]||''))}</div>
      <p class="muted">${esc(f.village)} ${f.phone?'· '+esc(f.phone):''} · ${esc(CROPS[c.crop]?.name)} · ${esc(PROBLEMS[c.type])} · ${nice(c.at)}</p><p>${esc(c.text)}</p>
      <button data-thread="${esc(c.thread)}">Open chat</button></article>`}).join(''):'<p>No reports awaiting a reply in this province.</p>'}
    <h3>Registered crops</h3><p class="muted">Red flags current risks. Grey means no current forecast.</p>${crops.length?`<div class="scroll"><table><tr><th>Farmer</th><th>Crop</th><th>Harvest</th><th>Water</th><th>Outlook</th></tr>
      ${crops.map(c=>`<tr><td>${esc(db.farmers[c.farmer]?.name)}</td><td>${esc(CROPS[c.crop].name)}</td><td>${nice(c.harvest)}</td><td>${esc(WATER[c.water]?.name)}</td><td>${chip(c.light,c.light==='none'?'Unavailable':c.light)}</td></tr>`).join('')}</table></div>`:'<p>None registered.</p>'}
  </section></div>`;
}

/* ---------- shell ---------- */
let revision = 0;
const root = createRoot(document.getElementById('root'));
function OfflineStatus({ready,lastSync}){
  const [installed,setInstalled]=React.useState(false);
  React.useEffect(()=>{navigator.serviceWorker?.ready.then(()=>setInstalled(true));},[]);
  return <small>{installed&&ready?'Offline ready':'Preparing offline access'}{lastSync?' / Last sync '+new Date(lastSync).toLocaleString('en-GB',{dateStyle:'short',timeStyle:'short'}):''}</small>;
}
function App({revision}){
  const [snapshot,setSnapshot]=React.useState(null);
  if (!signedIn) return <>
    <main className="portal">
      <section>
        <div className="wordmark"><img width="84" src="/logo.svg" alt=""/>SAFEPLANT <strong>PNG</strong></div>
        <h1>SafePlant<br/>farming portal</h1>
        <p>Smart farming. Early warnings.<br className="wide"/> Better harvests.</p>
      </section>
      <section className="signin">
        <Account/>
        <Install portal/>
      </section>
    </main>
    <div id="toast" role="status" hidden></div>
  </>;
  const tabs = [['check','Check my crop'],['crops','My crops'],['report','Report a problem'],['me','My details']];
  const net=session.status();
  const screen = (state.role==='admin' ? adminScreen(snapshot) : {check:checkScreen,crops:cropsScreen,report:reportScreen,me:meScreen}[state.tab](snapshot?.farm));
  return <>
    <div className="wrap">
      <header><h1><img width="34" src="/logo.svg" alt=""/>SafePlant <span>PNG</span></h1><div className="row">
        {state.role==='farmer' && <button id="lang" data-act="lang">{state.lang==='en'?'Tok Pisin':'English'}</button>}
        <Messages reconcile={reconcileReports} call={call} role={state.role} title={r=>cropName(r.crop)+' - '+PROBLEMS[r.type]} notify={toast} refresh={(thread,message)=>{
          const report=(db||state).concerns.find(c=>c.thread===thread);
          if(report){report.reply=db?message:'';render(false);}
        }}/>
        <strong>{db?displayName:state.me.name}</strong><button data-act="exit">Sign out</button>
      </div></header>
      <div id="status" aria-live="polite">
        {db?<div className="row between">Advisor dashboard <button className="link" data-act="sync">Refresh reports</button></div>:<>
          <div className="row between">
            <span><span className={'dot '+(!net.offline?'up':'')}/>{net.message}</span>
            {net.pending>0&&<b>{net.pending} pending</b>}
            {state.needsAuth?<button className="link" data-act="exit">Return to sign in</button>:<button className="link" data-act="sync">{T('Update now')}</button>}
          </div>
          {net.storageIssue?<p role="alert">{net.storageIssue}</p>:<OfflineStatus ready={net.ready} lastSync={state.lastSync}/>}
          {net.offline&&<p>Historical checks still work. Live weather and new notices need a connection.</p>}
        </>}
      </div>
      {state.role==='farmer' && <nav id="tabs" aria-label="Sections">{tabs.map(([k,l])=><button key={k} data-act="tab" data-t={k} className={state.tab===k?'on':''}>{T(l)}</button>)}</nav>}
      {state.role==='farmer'&&state.tab==='me'&&<ProfilePhoto call={call} name={state.me.name}/>}
      <FieldDesk state={state} call={call} notify={toast} onSnapshot={setSnapshot}/>
      {!db&&state.tab==='me'&&<Install/>}
      <main id="main"><React.Fragment key={revision}>{template(screen)}</React.Fragment></main>

    </div><div id="toast" role="status" hidden></div>
  </>;
}
function render(remount=true){
  document.body.dataset.role=!signedIn?'portal':state.role;
  if (remount!==false) revision++;
  flushSync(()=>root.render(<App revision={revision}/>));
}

document.addEventListener('click', e=>{
  const b = e.target.closest('[data-act]'); if(!b) return;
  const a = b.dataset.act;
  if(a==='exit'||a==='forget')return session.logout(a==='forget');
  if (a==='tab') state.tab=b.dataset.t;
  else if (a==='lang') state.lang = state.lang==='en'?'tp':'en';
  else if (a==='sync') return sync(false);
  else if (a==='layer') layer=b.dataset.k;
  else if (a==='pick') picked=b.dataset.p;
  else if (a==='useDate') { const len=Date.parse(form.harvest)-Date.parse(form.plant); form.plant=result.alt.date.plant; form.harvest=addDays(form.plant,Math.round(len/DAY)); return runAnalysis(); }
  else if (a==='register') {
    if (!state.me.name) { state.tab='me'; save(); render(); return toast('Add your name first, then register the crop.'); }
    const c = {id:uid(), ...result.q};
    if (state.crops.some(x=>x.crop===c.crop&&x.plant===c.plant)) return toast('Already registered.');
    state.crops.push(c); queue('crop', c).then(ok=>{if(ok)toast('Crop saved on this device.');}); state.tab='crops';
  }
  else if (a==='removeCrop') { const c=state.crops.find(x=>x.id===b.dataset.id); state.crops=state.crops.filter(x=>x!==c); queue('crop',c,true); }
  else if (a==='report') { reportCrop=b.dataset.crop; state.tab='report'; }
  else if (a==='speak') { if(!window.speechSynthesis) return toast('This phone cannot read aloud.'); speechSynthesis.cancel(); return speechSynthesis.speak(new SpeechSynthesisUtterance($('.verdict .head').innerText+'. '+$('.verdict .whyRisk').innerText+'. '+$('.verdict .score').innerText)); }
  if(!db&&a==='lang')save(); render();
});
document.addEventListener('change', e=>{
  if (e.target.id==='pickSel') { picked=e.target.value; return render(); }
  const f = e.target.closest('#checkForm'); if(!f) return;
  form[e.target.name] = e.target.value; result = null;
  if ((e.target.name==='crop'||e.target.name==='plant') && form.plant) { form.harvest = addDays(form.plant, CROPS[form.crop].days); f.elements.namedItem('harvest').value=form.harvest; }
  render(false);
});
document.addEventListener('submit', async e=>{
  e.preventDefault();
  const f = e.target, v = Object.fromEntries(new FormData(f));
  if (f.id==='checkForm') { form=v; return runAnalysis(); }
  if (f.id==='meForm') { Object.assign(state.me, v); state.dirty=uid(); if(await save())toast('Details saved on this device.');sync(true); return render(); }
  if (f.id==='reportForm') {
    if (!state.me.name) { state.tab='me'; save(); render(); return toast('Add your name first so the admin knows who to help.'); }
    const file=v.attachment;delete v.attachment;
    try{ f.querySelector('button').disabled=true;v.image=await cropImage(file); }
    catch(e){f.querySelector('button').disabled=false;return toast(e.message);}
    const c = {id:uid(), ...v, province:state.me.province, at:today(), reply:''};
    state.concerns.push(c);
    if(await queue('concern',c))toast('Report saved. It will sync when connected.');
    return render();
  }
  try {
    if (f.id==='grantForm') { db = await call('admin/grant', {province:picked, farmer:v.farmer, amount:+v.amount, note:v.note}); toast('Grant approved.'); }
    render();
  } catch(err) { toast(err.message==='offline'?'Admin needs an internet connection.':err.message); }
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).catch(()=>toast('Offline installation failed. Check your connection.'));
render();
