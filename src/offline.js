// Each local farm is a password-encrypted snapshot. No password or advisor data is persisted.

const random=n=>crypto.getRandomValues(new Uint8Array(n));
let database;
function open(){
  if(!database)database=new Promise((resolve,reject)=>{
    const req=indexedDB.open('safeplant-farmers',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('farms');
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
  return database;
}
async function access(id,method,value){
  const db=await open();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('farms',method==='get'?'readonly':'readwrite');
    const store=tx.objectStore('farms');
    const req=method==='put'?store.put(value,id):store[method](id);
    tx.oncomplete=()=>resolve(req.result);
    tx.onabort=()=>reject(tx.error);
  });
}

export async function openFarm(email,password,onlineId){
  if(!globalThis.indexedDB||!globalThis.crypto?.subtle)throw Error('Offline access requires HTTPS or localhost and browser storage.');
  const bytes=new TextEncoder();
  const id=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes.encode(email.trim().toLowerCase()))),n=>n.toString(16).padStart(2,'0')).join('');
  const record=await access(id,'get');
  if(!record&&!onlineId)throw Error('Sign in online once on this device before using offline access.');
  const salt=record?.salt||random(16);
  const base=await crypto.subtle.importKey('raw',bytes.encode(password),'PBKDF2',false,['deriveKey']);
  const key=await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  const additionalData=bytes.encode(id);
  let saved=null;
  if(record){
    try{
      const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:record.iv,additionalData},key,record.cipher);
      saved=JSON.parse(new TextDecoder().decode(raw));
      if(!saved.me?.id||onlineId&&saved.me.id!==onlineId)throw Error();
    }catch{throw Error('Cannot unlock the saved farm. Check your farmer email and password.');}
  }
  let writes=Promise.resolve();
  function put(snapshot){
    const json=JSON.stringify(snapshot);
    writes=writes.catch(()=>{}).then(async()=>{
      const iv=random(12);
      const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData},key,bytes.encode(json));
      await access(id,'put',{iv,salt,cipher});
    });
    return writes;
  }
  return {saved,put,flush:()=>writes,remove:async()=>{await writes;await access(id,'delete');}};
}

export function mergeCrops(crops,changes){
  let next=crops.slice();
  for(const item of changes){
    if(item.kind!=='crop')continue;
    next=next.filter(c=>c.id!==item.data.id);
    if(!item.remove)next.push(item.data);
  }
  return next;
}

export function mergeReports(reports,changes){
  const byId=new Map(reports.map(c=>[c.id,c]));
  for(const item of changes)if(item.kind==='concern'&&!byId.has(item.data.id))byId.set(item.data.id,item.data);
  return [...byId.values()];
}

export function queueBackgroundSync(){
  if(!navigator.serviceWorker)return;
  navigator.serviceWorker.ready.then(reg=>reg.sync?.register('safeplant-outbox')).catch(()=>{});
}
