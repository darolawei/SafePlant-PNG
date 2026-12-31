import React,{useEffect,useState} from 'react';

export function Avatar({name,image}){
  const initials=name.replace(/^Sample: /,'').trim().split(/\s+/).slice(0,2).map(word=>word[0]).join('').toUpperCase();
  return image?<img className="avatar" src={image} alt=""/>:<span className="avatar" aria-hidden="true">{initials||'?'}</span>;
}

export function ProfilePhoto({call,name}){
  const [photo,setPhoto]=useState(null),[busy,setBusy]=useState(true),[status,setStatus]=useState('');
  useEffect(()=>{
    call('photo',{action:'get'}).then(r=>setPhoto(r.image)).catch(()=>setStatus('Could not load photo.')).finally(()=>setBusy(false));
  },[]);
  async function change(file){
    setBusy(true);
    setStatus('');
    try{
      let image=null;
      if(file){
        if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>8*1024*1024)throw Error('Choose a JPG, PNG or WebP up to 8 MB.');
        const bitmap=await createImageBitmap(file);
        const canvas=document.createElement('canvas');
        canvas.width=canvas.height=240;
        const ctx=canvas.getContext('2d');
        const size=Math.min(bitmap.width,bitmap.height);
        ctx.fillStyle='white';ctx.fillRect(0,0,240,240);
        ctx.drawImage(bitmap,(bitmap.width-size)/2,(bitmap.height-size)/2,size,size,0,0,240,240);
        bitmap.close();
        image=canvas.toDataURL('image/jpeg',0.83);
      }
      const result=await call('photo',{action:file?'save':'remove',image});
      setPhoto(image);
      setStatus(result.queued?'Saved on device. Pending sync.':file?'Profile picture saved.':'Profile picture removed.');
    }catch(e){setStatus(e.message);}
    finally{setBusy(false);}
  }
  return <section className="card profilePhoto">
    <div className="row"><Avatar name={name} image={photo}/><div><h2>Profile picture</h2>Visible to your advisors</div></div>
    <label>Choose a photo (JPG, PNG or WebP, up to 8 MB)
      <input type="file" disabled={busy} accept="image/jpeg,image/png,image/webp" onChange={e=>{
        const file=e.target.files[0];e.target.value='';if(file)change(file);
      }}/>
    </label>
    {photo&&<button disabled={busy} onClick={()=>change(null)}>Remove picture</button>}
    <div role="status">{busy?'Loading...':status}</div>
  </section>;
}
