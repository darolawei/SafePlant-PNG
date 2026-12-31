import {openFarm,mergeCrops,mergeReports,queueBackgroundSync} from './offline.js';

export function farmSession(state,render,toast){
  let vault,token='',busy=false,closing=false,writing=0;
  let saved={},cache={},requests=[],storageIssue='',connection='Checking connection';
  let retryAt=0;
  const redraw=()=>{if(state.me.id&&!closing)render(false);};
  const pending=()=>state.outbox.length+requests.length+(state.dirty?1:0);
  function status(){
    const offline=connection==='Server unavailable';
    const message=state.needsAuth?'Offline access · Sign in online to sync':offline?'Offline · Working on this device':connection;
    return {message,offline:offline||state.needsAuth,pending:pending(),busy,storageIssue,writing,ready:!!vault&&!storageIssue};
  }
  async function save(){
    if(!vault||closing||state.role==='admin')return false;
    const {me,crops,outbox,dirty,lang,concerns,grants,lastSync}=state;
    writing++;
    try{
      await vault.put({me,crops,outbox,dirty,lang,concerns,grants,lastSync,token,cache,requests});
      const previous=storageIssue;
      storageIssue='';
      if(previous)redraw();
      return true;
    }catch{
      storageIssue='Device storage failed. Stay on this page and reconnect before closing.';
      redraw();return false;
    }finally{writing--;}
  }
  function connectivity(message){
    if(connection===message)return;
    connection=message;
    redraw();
  }
  async function network(path,body,auth=token){
    let res;
    try{
      const controller=new AbortController();
      const timer=setTimeout(()=>controller.abort(),path==='monitor'?30000:path==='login'?90000:60000);
      try{
        res=await fetch('/api/'+path,{method:body?'POST':'GET',signal:controller.signal,
          headers:{'Content-Type':'application/json',...(auth?{Authorization:'Bearer '+auth}:{})},
          body:body?JSON.stringify(body):undefined});
      }finally{clearTimeout(timer);}
    }catch{
      retryAt=Date.now()+10000;
      connectivity('Server unavailable');
      throw Error('offline');
    }
    if(res.status>=500){connectivity('Server unavailable');throw Error('offline');}
    const json=await res.json().catch(()=>null);
    if(!json){connectivity('Server unavailable');throw Error('offline');}
    if(res.status===401&&auth&&state.me.id){
      state.needsAuth=true;
      redraw();
    }
    if(!res.ok)throw Error(json.error||'Request failed');
    retryAt=0;
    connectivity('Connected');
    return json;
  }
  async function login(values,create){
    let data;
    try{data=await network(create?'register':'login',values,'');}
    catch(e){
      if(create||values.role!=='farmer'||e.message!=='offline')throw e;
      vault=await openFarm(values.email,values.password);
      const local=vault.saved;
      data={me:local.me,role:'farmer',name:local.me.name,crops:local.crops,offline:true,token:local.token};
    }
    token=data.token||'';
    if(data.role==='admin')return data;
    if(!data.offline){
      try{vault=await openFarm(values.email,values.password,data.me.id);}
      catch{storageIssue='Offline storage unavailable. Keep this page connected.';}
    }
    let legacy;
    const oldKey='sp_pending_'+data.me.id;
    try{legacy=JSON.parse(localStorage.getItem(oldKey));}catch{}
    saved=vault?.saved||legacy||{};
    cache=saved.cache||{};
    requests=saved.requests||[];
    const outbox=saved.outbox||[];
    Object.assign(state,{
      me:saved.dirty?saved.me:data.me,dirty:saved.dirty,outbox,
      crops:mergeCrops(data.crops,outbox),lang:saved.lang||'en',
      concerns:mergeReports(saved.concerns||[],outbox),grants:saved.grants||[],
      lastSync:saved.lastSync||0,needsAuth:!token
    });
    if(await save()){
      try{localStorage.removeItem(oldKey);localStorage.removeItem('sp_forecast_'+data.me.id);}catch{}
    }
    return data;
  }
  function chatView(thread){
    const rows=cache.inbox||[];
    return rows.map(item=>{
      const r=item.id===thread?{...item,...cache['thread:'+item.id]}:{...item};
      const pending=requests.filter(x=>x.path==='chat'&&x.body.thread===r.id);
      if(pending.length){
        const local=pending.map(x=>({text:x.body.message,role:'farmer',name:state.me.name,at:x.at,pending:true,clientId:x.body.clientId}));
        r.last=local.at(-1);
        if(r.messages)r.messages=r.messages.concat(local.filter(m=>!r.messages.some(old=>old.clientId===m.clientId)));
      }
      return r;
    });
  }
  function remember(path,body,data){
    if(path==='chat'){
      cache.inbox=data.map(({messages,image,...r})=>r);
      const row=data.find(r=>r.id===body.thread);
      if(row?.messages)cache['thread:'+row.id]={messages:row.messages,image:row.image};
    }else if(path==='monitor'&&body.action==='dashboard')cache.dashboard=data;
    else if(path==='monitor'&&body.action==='noticeFile')cache['file:'+body.id]=data;
    else if(path==='photo'&&body.action==='get')cache.photo=data;
    else return;
    save();
  }
  function cached(path,body){
    if(path==='monitor'&&body.action==='dashboard'&&cache.dashboard){
      const d=cache.dashboard;
      return {...d,offline:true,bulletins:d.bulletins.filter(n=>Date.now()-n.at<7*86400000)};
    }
    if(path==='photo'&&body.action==='get'&&cache.photo)return cache.photo;
    if(path==='monitor'&&body.action==='noticeFile'){
      const current=cache.dashboard?.bulletins.find(b=>b.id===body.id&&Date.now()-b.at<7*86400000);
      if(current&&cache['file:'+body.id])return cache['file:'+body.id];
    }
    if(path==='chat'&&body.action==='list'&&cache.inbox){
      if(body.thread&&!cache['thread:'+body.thread])throw Error('Open this chat online once to save it on this device.');
      return chatView(body.thread);
    }
    throw Error('offline');
  }
  async function call(path,body){
    if(state.role==='admin')return network(path,body);
    const queueable=path==='photo'&&['save','remove'].includes(body.action)
      ||path==='chat'&&body.action==='send'||path==='monitor'&&body.action==='location';
    if(path==='photo'&&body.action==='get'&&requests.some(x=>x.path==='photo'))return cache.photo;
    if(path==='chat'&&body.action==='send')body={...body,clientId:crypto.randomUUID()};
    try{
      if(state.needsAuth||Date.now()<retryAt||(queueable&&requests.length))throw Error('offline');
      const data=await network(path,body);
      if(path==='photo'&&body.action!=='get'){cache.photo={image:body.image||null};save();}
      if(path==='chat'&&body.action==='list'&&cache.inbox&&
         JSON.stringify(data)===JSON.stringify(chatView(body.thread)))return data;
      remember(path,body,data);
      return path==='chat'?chatView(body.thread):data;
    }catch(e){
      if(e.message!=='offline'&&!state.needsAuth)throw e;
      if(!queueable)return cached(path,body);
      requests.push({path,body,at:new Date().toISOString()});
      if(path==='photo')cache.photo={image:body.image||null};
      const persisted=await save();if(!state.needsAuth)queueBackgroundSync();redraw();
      if(!persisted)throw Error('Storage unavailable. Keep this session open until synced.');
      return path==='chat'?chatView(body.thread):{queued:true};
    }
  }
  async function sync(quiet=true){
    if(busy||closing||state.role!=='farmer'||!state.me.id||state.needsAuth)return;
    busy=true;
    try{
      do{
        const sent=state.outbox.slice(0,3),dirty=state.dirty;
        const out=await network('sync',{me:state.me,updateProfile:!!dirty,outbox:sent});
        if(closing)return;
        state.outbox=state.outbox.filter(x=>!sent.includes(x));
        if(state.dirty===dirty){
          state.dirty=null;
          if(out.me)state.me=out.me;
        }
        if(out.crops)state.crops=mergeCrops(out.crops,state.outbox);
        Object.assign(state,{model:out.model,concerns:mergeReports(out.concerns,state.outbox),grants:out.grants,lastSync:Date.now()});
        await save();
      }while(state.outbox.length||state.dirty);
      while(requests.length&&!closing){
        const {path,body}=requests[0];
        const data=await network(path,body);
        requests.shift();remember(path,body,data);await save();
      }
      if(!quiet)toast('Farm records synced.');
    }catch(e){
      if(!quiet||e.message!=='offline')toast(e.message==='offline'?'Offline. Changes stay on this device.':e.message);
      if(pending()&&!state.needsAuth)queueBackgroundSync();
    }finally{busy=false;redraw();}
  }
  async function logout(forget=false){
    if(closing)return;
    if(forget&&pending())return toast('Sync pending changes before removing offline data.');
    if(forget&&!confirm('Remove this farmer’s saved data from this device?'))return;
    const previous=token;
    token='';
    if(!forget&&pending()&&(!vault||storageIssue)){token=previous;return toast('Reconnect and sync before signing out.');}
    if(!forget&&vault&&!(await save())){token=previous;return;}
    closing=true;
    if(forget&&vault)await vault.remove();
    if(previous)await Promise.race([network('logout',{},previous).catch(()=>{}),new Promise(resolve=>setTimeout(resolve,1500))]);
    location.reload();
  }
  function reconnect(){
    if(!state.me.id||state.role!=='farmer')return;
    retryAt=0;
    sync();
  }
  window.addEventListener('online',reconnect);
  window.addEventListener('offline',()=>{connectivity('Server unavailable');});
  window.addEventListener('focus',()=>{if(pending()||connection==='Server unavailable')reconnect();});
  window.addEventListener('beforeunload',e=>{
    if(!closing&&pending()&&(writing||storageIssue)){e.preventDefault();e.returnValue='';}
  });
  setInterval(()=>{if((pending()||connection==='Server unavailable')&&navigator.onLine!==false)reconnect();},20000);
  navigator.serviceWorker?.addEventListener('message',async event=>{
    if(event.data==='safeplant-outbox'){
      await sync();
      event.ports[0]?.postMessage(pending()&&!state.needsAuth?'retry':'ok');
    }
  });
  return {call,status,login,logout,sync,save,pending};
}
