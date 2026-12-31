import {pngDate,cell} from '../src/outlook.js';

// CHIRPS v3 monthly, final analyses. Read the containing pixel, never the full globe.
const files=new Map();
async function raster(month){
  if(!files.has(month)){
    const load=async()=>{
      const {fromUrl}=await import('geotiff');
      const url='https://data.chc.ucsb.edu/products/CHIRPS/v3.0/monthly/global/cogs/chirps-v3.0.'+month.replace('-','.')+'.cog';
      const file=await fromUrl(url,{allowFullFile:false,cacheSize:40},AbortSignal.timeout(18000));
      return file.getImage();
    };
    files.set(month,load().catch(e=>{files.delete(month);throw e;}));
    if(files.size>4)files.delete(files.keys().next().value);
  }
  return files.get(month);
}
export async function rainfall(place,month){
  const image=await raster(month);
  const [west,north]=image.getOrigin(),[dx,dy]=image.getResolution();
  const x=Math.floor((place.lon-west)/dx),y=Math.floor((place.lat-north)/dy);
  const [values]=await image.readRasters({window:[x,y,x+1,y+1],samples:[0],signal:AbortSignal.timeout(15000)});
  const rain=values[0];
  if(!Number.isFinite(rain)||rain<0||rain>5000)return null;
  return {month,rain:Math.round(rain)};
}
const pending=new Map();
export async function satellite(place,query){
  const date=new Date(pngDate().slice(0,7)+'-01');
  date.setUTCMonth(date.getUTCMonth()-1);
  const month=date.toISOString().slice(0,7);
  const key=cell(place)+'/'+month;
  const cached=await query('SELECT payload FROM satellite WHERE id=$1',[key]);
  if(cached.length)return cached[0].payload;
  if(!pending.has(key))pending.set(key,(async()=>{
    try{
      const result=await rainfall(place,month);
      await query('INSERT INTO satellite VALUES ($1,$2) ON CONFLICT DO NOTHING',[key,JSON.stringify(result)]);
      return result;
    }finally{pending.delete(key);}
  })());
  return pending.get(key);
}
