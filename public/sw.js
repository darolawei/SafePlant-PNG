const CACHE='safeplant-shell-__VERSION__';
const files=/*BUILD_FILES*/[];
self.addEventListener('install',event=>event.waitUntil((async()=>{
  if(!files.length)throw Error('Build the app before installing offline support.');
  const cache=await caches.open(CACHE);
  await cache.addAll(files.map(path=>new Request(path,{cache:'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  await self.clients.claim();
  for(const key of await caches.keys())if(key.startsWith('safeplant-shell-')&&key!==CACHE)await caches.delete(key);
})()));
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/'))return;
  const path=request.mode==='navigate'?'/':url.pathname;
  if(!files.includes(path))return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    if(request.mode==='navigate'){
      try{
        const response=await fetch(request,{signal:AbortSignal.timeout(4000)});
        if(response.ok)return response;
      }catch{}
    }
    return await cache.match(path)||fetch(request);
  })());
});

// Keep the decryption key and session in the unlocked farmer's page only.
self.addEventListener('sync',event=>{
  if(event.tag!=='safeplant-outbox')return;
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    await Promise.all(windows.map(client=>new Promise((resolve,reject)=>{
      const channel=new MessageChannel();
      const timer=setTimeout(()=>reject(Error('The farm is not ready')),25000);
      channel.port1.onmessage=event=>{
        clearTimeout(timer);
        channel.port1.close();
        if(event.data==='retry')reject(Error('Retry when connected'));
        else resolve();
      };
      client.postMessage('safeplant-outbox',[channel.port2]);
    })));
  })());
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  event.waitUntil((async()=>{
    const [client]=await self.clients.matchAll({type:'window'});
    if(client)return client.focus();
    return self.clients.openWindow('/');
  })());
});
