import React,{useState} from 'react';
import {CROPS} from './model.js';
import {riskLabels} from './outlook.js';
import {explain} from './explain.js';
import {NoticeContent} from './Notices.jsx';
import './farmerAlerts.css';

const stamp=value=>new Date(value).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Pacific/Port_Moresby'});
const tok={dry:'Wara i sot',wet:'Bikpela ren',sustained:'Planti ren long wik',frost:'Kol long nait',heat:'Bikpela san',harvest:'Taim bilong kisim kaikai'};
const icons={
  bell:'M5 10a7 7 0 0 1 14 0c0 5 2 6 2 7H3c0-1 2-2 2-7M10 20a2.5 2.5 0 0 0 4 0',
  notice:'M3 5h18v12H9l-6 4zM7 9h10M7 13h6',
  down:'M6 9l6 6 6-6',
  warning:'M12 3 2 21h20L12 3zM12 10v4m0 3v.2',
  check:'M4 12l5 5L20 6'
};
function Icon({name}){
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]}/></svg>;
}

function CropAlert({crop,tp}){
  const r=crop.forecast;
  const info=explain(crop.crop,r,{tp});
  const risks=r.risks.map(key=>tp?tok[key]:riskLabels[key][0]);
  return <article className={'farmIssue '+(r.level===2?'danger':'caution')}>
    <div className="issueTop">
      <h3>{tp?CROPS[crop.crop].tp:CROPS[crop.crop].name}</h3>
      <span className="issueBadge"><Icon name="warning"/>{tp?info.label:r.level===2?'High risk':'Warning'}</span>
    </div>
    <small>{crop.province} · {r.area} · {stamp(r.fetched)} PNG</small>
    <p className="issueReasons">{risks.join(' · ')}</p>
    <div className="issueAction">
      <strong>{tp?'Samting yu ken mekim':'What to do'}</strong>
      {info.steps.map(step=><p key={step}>{step}</p>)}
    </div>
    <details>
      <summary>{tp?'Bilong wanem?':'Why this alert?'}</summary>
      {info.reasons.map(reason=><p key={reason}>{reason}</p>)}
      <small>{r.rain} mm {tp?'ren long':'rain over'} {r.days} {tp?'de':'days'} · {r.low}–{r.high} °C</small>
    </details>
  </article>;
}

export default function FarmerAlerts({items,call,tp,loading,ready}){
  const crops=items.filter(i=>i.crop).sort((a,b)=>b.crop.forecast.level-a.crop.forecast.level||b.crop.forecast.fetched-a.crop.forecast.fetched);
  const updates=items.filter(i=>i.bulletin).sort((a,b)=>b.bulletin.at-a.bulletin.at);
  const [showUpdates,setShowUpdates]=useState(!crops.length&&updates.length>0);
  const labels=tp?['Tok lukaut','Toksave']:['Crop alerts','Advisor notices'];
  return <section className="farmInbox" id="farmInbox" aria-label={tp?'Tok lukaut na toksave':'Farm alerts and notices'}>
    <div className="farmSwitch" role="group" aria-label={tp?'Makim':'Show'}>
      {[crops,updates].map((group,i)=><button key={i} aria-pressed={showUpdates===!!i} onClick={()=>setShowUpdates(!!i)}>
        {labels[i]} <b>{group.length}</b>
      </button>)}
    </div>
    {!ready?<p className="farmEmpty" role="status">{loading?'Loading…':'Farm updates unavailable. Refresh the outlook.'}</p>:
      showUpdates?updates.length?updates.map(({bulletin:n})=><article key={n.id} className="farmerNews">
        <div className="newsAuthor"><Icon name="notice"/><div><strong>{n.by}</strong><small>{n.province==='all'?(tp?'Olgeta fama':'All farmers'):n.province} · {stamp(n.at)} PNG</small></div></div>
        <NoticeContent notice={n} call={call}/>
      </article>):<p className="farmEmpty">{tp?'I no gat nupela toksave.':'No current notices from your advisors.'}</p>:
      crops.length?crops.map(item=><CropAlert key={item.id} crop={item.crop} tp={tp}/>):<div className="farmEmpty">
        <Icon name="check"/><strong>{tp?'I no gat tok lukaut nau.':'No active crop alerts'}</strong>
        <small>{tp?'Sekim weda bilong 7 de.':'Check forecast coverage in your seven-day outlook.'}</small>
      </div>}
  </section>;
}

export function AlertToggle({tp,expanded,count,unread,toggle}){
  return <button className="farmBell" aria-expanded={expanded} aria-controls={expanded?'farmInbox':undefined} onClick={toggle}>
    <Icon name="bell"/>{tp?'Tok lukaut':'Farm alerts'}
    <b aria-live="polite" className={unread&&count?'newRisk':''}>{count}</b><Icon name="down"/>
  </button>;
}
