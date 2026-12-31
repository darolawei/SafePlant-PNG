import React,{useEffect,useState} from 'react';

let prompt=null;
window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();
  prompt=event;
  window.dispatchEvent(new Event('install-ready'));
});

export default function Install({portal=false}){
  const [installed,setInstalled]=useState(()=>window.matchMedia?.('(display-mode: standalone)').matches||navigator.standalone);
  const [ready,setReady]=useState(false);
  const [available,setAvailable]=useState(!!prompt);
  useEffect(()=>{
    const done=()=>setInstalled(true),canInstall=()=>setAvailable(true);
    window.addEventListener('appinstalled',done);
    window.addEventListener('install-ready',canInstall);
    navigator.serviceWorker?.ready.then(()=>setReady(true));
    return ()=>{window.removeEventListener('appinstalled',done);window.removeEventListener('install-ready',canInstall);};
  },[]);
  async function install(){
    if(!prompt)return;
    await prompt.prompt();
    prompt=null;setAvailable(false);
  }
  return <details className={'installBox'+(portal?' portalInstall':'')}>
    <summary>{installed?'Offline access':'Install SafePlant'} · {ready?'App saved':'Checking offline support'}</summary>
    {!installed&&(available?<button type="button" onClick={install}>Install app</button>:<p>In Chrome or Edge, use the browser menu to install. On iPhone, open in Safari and choose Share → Add to Home Screen.</p>)}
    <p>Sign in as a farmer while connected on your own device. Wait for “Offline ready”. Use the same email and password to unlock this farm without a connection. Advisors need the server.</p>
    {!portal&&<button type="button" data-act="forget">Remove saved farm and sign out</button>}
  </details>;
}
