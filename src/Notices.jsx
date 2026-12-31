import React,{useRef,useState} from 'react';
import {towns} from './outlook.js';

const drafts=[
  {title:'Drought recovery and seed supply',date:'11 November 2026',
    source:'https://dal.gov.pg/news/dal-mobilises-development-partners-for-urgent-seed-supply-and-el-nio-drought-recovery',
    text:'On 11 November 2026, PNG’s Department of Agriculture and Livestock reported plans to source seeds, develop provincial seed gardens and improve irrigation support for communities affected by drought. Ask your local agriculture officer about availability in your area. Use Report a problem to tell your advisor about crop losses or seed shortages.'},
  {title:'Rice seed production in Central Province',date:'9 November 2026',
    source:'https://dal.gov.pg/news/dal-advances-sabusa-rice-seed-bank-and-wanapa-commercial-farming-project',
    text:'On 9 November 2026, PNG’s Department of Agriculture and Livestock reported plans for a rice seed centre at Sabusa and rice farming at Wanapa in Central Province. The announcement described a proposed project. Check with your local agriculture officer before making plans to collect seed.'},
  {title:'Check local weather warnings',date:'PNG National Weather Service · Live link',
    source:'https://www.pngmet.gov.pg/public-wx/warnings/',
    text:'Before planting, check the PNG National Weather Service page for current warnings affecting your area. If you see flooding or crop damage, use Report a problem to update your advisor. This reminder does not indicate that an official warning is in effect.'}
];

export function NoticeContent({notice,call}){
  const [error,setError]=useState('');
  async function download(){
    try{
      const {file}=await call('monitor',{action:'noticeFile',id:notice.id});
      const link=document.createElement('a');
      link.href=file;
      link.download=notice.filename;
      link.click();
    }catch(e){setError(e.message);}
  }
  return <>
    {notice.title&&<h3>{notice.title}</h3>}
    <p style={{whiteSpace:'pre-wrap'}}>{notice.text}</p>
    <div className="row">
      {notice.source&&<a href={notice.source} target="_blank" rel="noreferrer">Open source ({new URL(notice.source).hostname})</a>}
      {notice.filename&&<button onClick={download}>Download {notice.filename}</button>}
    </div>
    {error&&<p role="alert">{error}</p>}
  </>;
}

export function Composer({send,staff,farms,onPosted}){
  const [draft,setDraft]=useState(null),[preview,setPreview]=useState(false);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const upload=useRef(null);
  const start=(item={})=>{
    setDraft({title:'',text:'',source:'',province:'',farmer:'',...item});
    setError('');setPreview(false);
  };
  const change=patch=>{setError('');setDraft(d=>({...d,...patch}));};
  async function attach(e){
    const selected=e.target.files[0];
    if(!selected)return;
    change({file:null,filename:''});
    if(!['application/pdf','image/jpeg','image/png'].includes(selected.type)||selected.size>2*1024*1024){
      e.target.value='';return setError('Choose a PDF, JPG or PNG up to 2 MB.');
    }
    setBusy(true);
    const reader=new FileReader();
    reader.onload=()=>change({filename:selected.name,file:reader.result});
    reader.onerror=()=>setError('Unable to read the attachment.');
    reader.onloadend=()=>setBusy(false);
    reader.readAsDataURL(selected);
  }
  if(!draft)return <div className="composeNotice">
    {!staff&&<>
      <h3>Ready to review</h3>
      <p className="muted">These drafts have not been sent. Check the original source before sharing.</p>
      {drafts.map(d=><div className="draftLine" key={d.source}>
        <div><strong>{d.title}</strong><small>{d.date} · <a href={d.source} target="_blank" rel="noreferrer">Read source</a></small></div>
        <button onClick={()=>start(d)}>Use draft</button>
      </div>)}
    </>}
    <button className="primary" onClick={()=>start()}>{staff?'Add staff note':'Write a notice'}</button>
  </div>;
  const farm=farms.find(f=>f.id===draft.farmer);
  const audience=staff?'Staff only · '+farm?.name:draft.province==='all'?'All farmers in SafePlant':'Farmers in '+draft.province;
  async function post(){
    setBusy(true);
    try{
      if(await send({...draft,action:staff?'intervention':'broadcast'})){
        setDraft(null);setPreview(false);onPosted();
      }else setError('Could not save. Check the message and attachment.');
    }finally{setBusy(false);}
  }
  return <div className="composeNotice">
    {preview?<div className="noticePreview">
      <small>{staff?'Private note preview':'Notice preview · Visible for 7 days'}</small>
      <strong>{audience}</strong>
      <h3>{draft.title}</h3><p>{draft.text}</p>
      {draft.source&&<a href={draft.source} target="_blank" rel="noreferrer">{draft.source}</a>}
      {draft.file&&<p>Attachment · {draft.filename}</p>}
      {draft.file?.startsWith('data:image/')&&<img src={draft.file} alt="Attachment preview"/>}
      <div className="row">
        <button disabled={busy} onClick={()=>setPreview(false)}>Edit</button>
        <button className="primary" disabled={busy} onClick={post}>{busy?'Saving...':staff?'Save private note':'Send to '+audience.toLowerCase()}</button>
      </div>
    </div>:<form onSubmit={e=>{
      e.preventDefault();e.stopPropagation();
      if(draft.source){
        try{const u=new URL(draft.source);if(u.protocol!=='https:'||u.username||u.password)throw Error();}
        catch{return setError('Enter a valid HTTPS source link.');}
      }
      if(!busy&&draft.text.trim()){setError('');setPreview(true);}
    }}>
      <div className="two">
        {staff?<label>Farmer · staff only<select value={draft.farmer} required onChange={e=>change({farmer:e.target.value,province:farms.find(f=>f.id===e.target.value)?.province})}>
          <option value="">Choose a farmer</option>{farms.map(f=><option key={f.id} value={f.id}>{f.name} · {f.province}</option>)}
        </select></label>:<label>Send to<select value={draft.province} required onChange={e=>change({province:e.target.value})}>
          <option value="">Choose audience</option><option value="all">All farmers</option>
          {Object.keys(towns).sort().map(p=><option key={p}>{p}</option>)}
        </select></label>}
        <label>Title<input maxLength={100} required value={draft.title} onChange={e=>change({title:e.target.value})}/></label>
      </div>
      <label>Message · {draft.text.length}/500<textarea rows="5" required maxLength={500} value={draft.text} onChange={e=>change({text:e.target.value})}/></label>
      <label>Source link (optional)<input type="url" maxLength={1000} placeholder="https://" value={draft.source} onChange={e=>change({source:e.target.value})}/></label>
      <label>Attachment (optional) · PDF, JPG or PNG up to 2 MB<input type="file" disabled={busy} ref={upload} accept="application/pdf,image/jpeg,image/png" onChange={attach}/></label>
      {draft.file&&<button type="button" onClick={()=>{upload.current.value='';change({file:null,filename:''});}}>Remove {draft.filename}</button>}
      <div className="row">
        <button className="primary" disabled={busy||!draft.text.trim()||!draft.title.trim()}>Preview</button>
        <button type="button" disabled={busy} onClick={()=>{setDraft(null);setError('');}}>Cancel</button>
      </div>
    </form>}
    {error&&<p role="alert">{error}</p>}
  </div>;
}
