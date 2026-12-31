import {Composer,NoticeContent} from './Notices.jsx';
﻿import React,{useState} from 'react';
import {CROPS} from './model.js';
import {explain} from './explain.js';
import {riskLabels} from './outlook.js';
import './advisorAlerts.css';

const stamp=at=>new Date(at).toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Pacific/Port_Moresby'});

function AlertRow({item}){
  const {farmer,crop}=item;
  const r=crop.forecast;
  const high=r.level===2;
  const info=explain(crop.crop,r);
  return <details className="alertEntry">
    <summary>
      <span className={high?'priority urgent':'priority watch'}>{high?'High risk':'Warning'}</span>
      <span className="alertFarmer"><strong>{farmer}</strong><small>{crop.province}</small></span>
      <span className="alertCrop">{CROPS[crop.crop].name}<small>{r.stage}</small></span>
      <span className="alertReason">{r.risks.map(k=>riskLabels[k][0]).join(' · ')}</span>
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20"><path d="M4 7l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
    </summary>
    <div className="alertBody">
      <div><h3>Why it was flagged</h3>{info.reasons.map(line=><p key={line}>{line}</p>)}</div>
      <div><h3>What to check</h3><ul>{info.steps.map(line=><li key={line}>{line}</li>)}</ul></div>
      <small>{r.area} · {r.rain} mm over {r.days} days · Forecast downloaded {stamp(r.fetched)} PNG time</small>
    </div>
  </details>;
}

export function NoticeList({items,farms,call}){
  return <div className="noticeList">{items.map(n=><article key={n.id}>
    <div className="row between">
      <strong>{n.farmer?farms.find(f=>f.id===n.farmer)?.name||'Farmer':n.province==='all'?'All farmers':n.province}</strong>
      <small>{n.farmer?'Staff only · '+n.province:n.province==='all'?'National notice':'Province notice'} · {stamp(n.at)} PNG</small>
    </div>
    <NoticeContent notice={n} call={call}/><small>{n.by}</small>
  </article>)}</div>;
}

export default function AdvisorAlerts({data,items,send,call}){
  const [tab,setTab]=useState('Alerts');
  const [province,setProvince]=useState('');
  const [urgent,setUrgent]=useState(false);
  const alerts=tab==='Alerts';
  const groups={Alerts:items,Notices:data.bulletins,'Staff notes':data.actions};
  const area=n=>n.crop?.province||n.province;
  const provinces=[...new Set(Object.values(groups).flat().map(area).filter(p=>p!=='all'))].sort();
  const matches=n=>!province||area(n)==='all'||province===area(n);
  const entries=groups[tab].filter(matches);
  const rows=alerts?entries.filter(n=>!urgent||n.crop.forecast.level===2)
    .sort((a,b)=>b.crop.forecast.level-a.crop.forecast.level||a.farmer.localeCompare(b.farmer)):
    entries.sort((a,b)=>b.at-a.at);
  return <section className="card advisorAlerts" aria-label="Farm alerts and notices">
    <div className="alertTop">
      <div className="alertTabs" role="group" aria-label="Activity type">
        {Object.entries(groups).map(([key,list])=><button key={key} aria-pressed={key===tab} onClick={()=>setTab(key)}>
          {key} <span>{list.filter(matches).length}</span>
        </button>)}
      </div>
      <select aria-label="Filter activity by province" value={province} onChange={e=>setProvince(e.target.value)}>
        <option value="">All provinces</option>
        {provinces.map(p=><option key={p}>{p}</option>)}
      </select>
    </div>
    <div className="alertIntro">
      <h2>{alerts?'Crop alerts':tab==='Notices'?'Farmer notices':'Internal follow-ups'}</h2>
      {alerts?<label><input type="checkbox" checked={urgent} onChange={e=>setUrgent(e.target.checked)}/>High risk only</label>:
        <small>{tab==='Notices'?'Send to all farmers or one province':'Visible only to authorised staff'}</small>}
    </div>
    {!alerts&&<><Composer key={tab} send={send} staff={tab==='Staff notes'} farms={data.farms} onPosted={()=>setProvince('')}/>
      <h3 style={{padding:'0 20px 12px'}}>{tab==='Notices'?'Sent notices':'Saved staff notes'}</h3></>}
    {!rows.length?<p className="alertEmpty" role="status">{alerts?(urgent?'No high-risk alerts match this filter.':'No active alerts. Check the risk monitor for forecast coverage.'):tab==='Notices'?'No notices sent for this selection.':'No staff notes for this selection.'}</p>:
      alerts?<div className="alertRows">
        <div className="alertLabels" aria-hidden="true"><span>Priority</span><span>Farmer / province</span><span>Crop / stage</span><span>Risk factors</span></div>
        {rows.map(n=><AlertRow key={n.id} item={n}/>)}
      </div>:<NoticeList call={call} items={rows} farms={data.farms}/>}
  </section>;
}
