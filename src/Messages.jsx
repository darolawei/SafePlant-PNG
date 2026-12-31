import {Avatar} from './ProfilePhoto.jsx';
﻿import React,{useState,useRef,useEffect} from 'react';

const stamp=at=>at.length===10?at:new Date(at).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});

export default function Messages({call,role,title,notify,refresh,reconcile}){
  const modal=useRef(null), log=useRef(null), sequence=useRef(0), previous=useRef(null);
  const [visible,setVisible]=useState(!document.hidden);
  const [rows,setRows]=useState([]),[selected,setSelected]=useState(null);
  const [drafts,setDrafts]=useState({}),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const active=rows.find(r=>r.id===selected);
  const total=rows.reduce((n,r)=>n+r.unread,0);
  const advisor=role==='admin';
  const [query,setQuery]=useState(''),[onlyUnread,setOnlyUnread]=useState(false);
  const [photos,setPhotos]=useState({});
  const sender=r=>advisor?r.farmer:'Advisor team';
  const waiting=rows.filter(r=>r.unread&&r.id!==selected);
  const filtered=rows.filter(r=>(!onlyUnread||r.unread)&&
    [sender(r),title(r),r.province,r.last.text].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a,b)=>Number(!!b.unread)-Number(!!a.unread));
  useEffect(()=>{
    if(!advisor)return;
    const needed=new Map(rows.filter(r=>r.photoVersion&&!photos[r.photoVersion]).map(r=>[r.photoVersion,r.id]));
    for(const [version,thread] of needed){
      call('photo',{action:'get',thread}).then(({image})=>setPhotos(old=>({...old,[version]:image}))).catch(()=>{});
    }
  },[rows,advisor]);
  useEffect(()=>{
    const original=document.title;
    if(total)document.title='('+total+') '+original;
    return ()=>{document.title=original;};
  },[total]);
  async function update(action='list',thread=selected,fields={}){
    const seq=++sequence.current;
    try{
      const data=await call('chat',{action,thread,...fields});
      if(seq===sequence.current){
        setRows(data); setError('');
        if(advisor&&action==='list')reconcile(data);
        const incoming=data.filter(r=>r.unread>(previous.current?.get(r.id)||0));
        if(incoming.length&&!modal.current.open)
          notify('Unread messages from '+[...new Set(incoming.map(sender))].join(', '));
        previous.current=new Map(data.map(r=>[r.id,r.unread]));
      }
      return true;
    }catch(e){
      if(seq===sequence.current)setError(e.message==='offline'?'Connect to the internet to chat.':e.message);
      return false;
    }
  }
  function open(id){
    if(!modal.current.open)modal.current.showModal();
    if(!id){setQuery('');setOnlyUnread(false);}
    setSelected(id);
    if(id===selected)update('list',id);
  }
  useEffect(()=>{
    function click(e){
      const button=e.target.closest('[data-thread]');
      if(button)open(button.dataset.thread);
    }
    document.addEventListener('click',click);
    return ()=>document.removeEventListener('click',click);
  },[]);
  useEffect(()=>{
    if(busy)return;
    const poll=()=>{setVisible(!document.hidden);if(!document.hidden)update();};
    poll();
    const timer=setInterval(poll,5000);
    document.addEventListener('visibilitychange',poll);
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',poll);};
  },[selected,busy]);
  const length=active?.messages?.length;
  useEffect(()=>{
    if(!length||!modal.current.open)return;
    if(log.current)log.current.scrollTop=log.current.scrollHeight;
    if(active.unread&&visible&&!busy&&navigator.onLine!==false)update('read',selected,{count:length});
  },[selected,length,active?.unread,visible,busy,active?.last.at]);
  async function send(e){
    e.preventDefault();e.stopPropagation();
    const message=drafts[selected]?.trim();
    if(!message||busy)return;
    setBusy(true);
    if(await update('send',selected,{message})){
      setDrafts(d=>({...d,[selected]:''}));
      refresh(selected,message);
    }
    setBusy(false);
  }
  return <>
    <button className="mail" onClick={()=>open(null)}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M3 4h18v13H9l-6 4zM7 9h10M7 13h6"/></svg>
      Messages <span aria-live="polite">{total>0?<b>{total} new</b>:error?'!':''}</span>
    </button>
    <dialog className="inbox" ref={modal} aria-label="Report messages" onClose={()=>setSelected(null)}>
      <div className="mailbox">
        <div className="row between">
          {selected?<button onClick={()=>open(null)}>Inbox {waiting.length>0&&<b>{waiting.reduce((n,r)=>n+r.unread,0)}</b>}</button>:<h2>Messages</h2>}
          <button onClick={()=>modal.current.close()}>Close</button>
        </div>
        {error&&<div role="alert">{error}</div>}
        {selected&&waiting.length>0&&<button className="incoming" aria-live="polite" onClick={()=>open(waiting[0].id)}>
          {sender(waiting[0])} &middot; {waiting[0].unread} unread {waiting.length>1?' + '+(waiting.length-1)+' other chats':''}
        </button>}
        {!selected&&<div className="chatFilters">
          <input type="search" aria-label="Search conversations" placeholder={advisor?'Search farmer, province or crop':'Search reports'} value={query} onChange={e=>setQuery(e.target.value)}/>
          <button aria-pressed={onlyUnread} onClick={()=>setOnlyUnread(!onlyUnread)}>Unread ({total})</button>
        </div>}
        {!selected?<div className="threadList">
          <p className="muted">{total?total+' unread':'All caught up'} &middot; {advisor?'Farmer reports':'Your reports'}</p>
          {!rows.length&&<p>{advisor?'New reports will appear here.':'Send a report under Report a problem to start a conversation with the advisor team.'}</p>}
          {!!rows.length&&!filtered.length&&<p>No matching conversations.</p>}
          {filtered.map(r=><button key={r.id} className={r.unread?'unseen':''} onClick={()=>open(r.id)}>
            <Avatar name={sender(r)} image={photos[r.photoVersion]}/>
            <div className="summary">
              <strong>{sender(r)}</strong>
              <small>{r.province} &middot; {title(r)}</small>
              <span>{r.last.role===role?'You: ':''}{r.last.text}</span>
            </div>
            <div className="when"><small>{stamp(r.last.at)}</small>{r.unread>0&&<b>{r.unread} new</b>}</div>
          </button>)}
        </div>:active?.messages?<React.Fragment key={selected}>
          <div className="chatTitle"><Avatar name={sender(active)} image={photos[active.photoVersion]}/>
            <div><h3>{sender(active)}</h3><small>{active.province} &middot; {title(active)}</small></div>
          </div>
          <div className="history" ref={log} role="log" aria-label="Conversation">
            {active.image&&<img src={active.image} alt="Crop damage attached to report" style={{width:"100%",borderRadius:10}}/>}
            {active.messages.map((m,i)=><div key={i} className={m.role===role?'bubble mine':'bubble'}>
              <small>{m.name} &middot; {m.role==='admin'?'Advisor':'Farmer'} &middot; {stamp(m.at)}</small>
              {m.text}{m.pending&&<small>Pending sync</small>}
            </div>)}
          </div>
          <form className="compose" onSubmit={send}>
            <textarea rows="2" maxLength={500} required aria-label="Message" placeholder="Write a message..." disabled={busy}
              value={drafts[selected]||''} onChange={e=>setDrafts({...drafts,[selected]:e.target.value})}/>
            <button className="primary" disabled={busy||!drafts[selected]?.trim()}>{busy?'Sending...':'Send'}</button>
          </form>
        </React.Fragment>:<p>{error?'Unable to open conversation.':'Loading conversation...'}</p>}
      </div>
    </dialog>
  </>;
}
