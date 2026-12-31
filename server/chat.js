import {randomUUID} from 'node:crypto';

export function startThread(db,c,legacy=false){
  if(c.thread)return;
  c.thread=randomUUID();
  const at=legacy?c.at:new Date().toISOString();
  const messages=[{role:'farmer',name:db.farmers[c.farmer]?.name||'Farmer',text:c.text||'Issue reported',at}];
  if(c.reply)messages.push({role:'admin',name:'Advisor',text:c.reply,at});
  db.chats[c.thread]={messages,seen:{}};
}

export function appendMessage(db,c,user,text){
  const chat=db.chats[c.thread];
  chat.messages.push({role:user.role,name:user.name,text,at:new Date().toISOString()});
  chat.seen[user.id]=chat.messages.length;
  c.reply=user.role==='admin'?text:'';
}

export function inbox(db,user,selected){
  return db.concerns.filter(c=>user.role==='admin'||c.farmer===user.id).map(c=>{
    const {messages,seen}=db.chats[c.thread];
    const last=messages.at(-1);
    const read=seen[user.id]??0;
    return {id:c.thread,photoVersion:db.photos?.[c.farmer]?.version,type:c.type,crop:c.crop,province:c.province,
      farmer:db.farmers[c.farmer]?.name||'Farmer',last,
      unread:messages.slice(read).filter(m=>m.role!==user.role).length,
      image:selected===c.thread?db.attachments?.[c.thread]:undefined,
      messages:selected===c.thread?messages:undefined};
  }).sort((a,b)=>b.last.at.localeCompare(a.last.at));
}
