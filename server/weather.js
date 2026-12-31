import {PGlite} from '@electric-sql/pglite';
import {cell,fresh,pngDate} from '../src/outlook.js';
import {addDays} from '../src/model.js';

export function parseForecast(input,ensemble,now=Date.now()){
  const d=input.daily,h=input.hourly,today=pngDate(now);
  const start=d.time.indexOf(today);
  if(start<7)throw Error('Missing weather history');
  const days=Array.from({length:7},(_,i)=>{
    const j=start+i;
    const row={rain:d.precipitation_sum[j],low:d.temperature_2m_min[j],high:d.temperature_2m_max[j],et:d.et0_fao_evapotranspiration[j]};
    if(d.time[j]!==addDays(today,i)||!Object.values(row).every(Number.isFinite)||row.rain<0||row.et<0||row.low>row.high)throw Error('Incomplete forecast');
    return {...row,date:d.time[j]};
  });
  const past=d.precipitation_sum.slice(start-7,start);
  if(!past.every(Number.isFinite))throw Error('Incomplete rainfall history');
  const hour=h.time.indexOf(new Date(now+36000000).toISOString().slice(0,13)+':00');
  const members=ensemble?.daily?.time?.[0]===today?Object.entries(ensemble.daily)
    .filter(([k,v])=>k.startsWith('precipitation_sum')&&v.length>=7&&v.slice(0,7).every(Number.isFinite))
    .map(([,v])=>v.slice(0,7).reduce((a,b)=>a+b,0)).sort((a,b)=>a-b):[];
  return {fetched:now,days,elevation:input.elevation,previousRain:Math.round(past.reduce((a,b)=>a+b,0)),
    humidity:h.relative_humidity_2m?.[hour]??null,moisture:h.soil_moisture_0_to_1cm?.[hour]??null,
    spread:members.length>=10?[.1,.9].map(p=>Math.round(members[Math.floor(p*members.length)])):null,members:members.length};
}
export async function download(place){
  const args={latitude:place.lat.toFixed(2),longitude:place.lon.toFixed(2),timezone:'Pacific/Port_Moresby',forecast_days:'7'};
  async function get(url,params){
    const r=await fetch(url+'?'+new URLSearchParams({...args,...params}),{signal:AbortSignal.timeout(12000)});
    if(!r.ok)throw Error('Weather service returned '+r.status);
    return r.json();
  }
  const [input,ensemble]=await Promise.all([
    get('https://api.open-meteo.com/v1/forecast',{daily:'precipitation_sum,temperature_2m_min,temperature_2m_max,et0_fao_evapotranspiration',hourly:'soil_moisture_0_to_1cm,relative_humidity_2m',past_days:'7'}),
    get('https://ensemble-api.open-meteo.com/v1/ensemble',{models:'gfs_seamless',daily:'precipitation_sum'}).catch(()=>null)
  ]);
  return parseForecast(input,ensemble);
}

export function weatherStore(path,fetcher=download){
  const sql=new PGlite(path);
  const inFlight=new Map(),retry=new Map();
  const ready=sql.exec(`
    CREATE TABLE IF NOT EXISTS satellite (id text PRIMARY KEY,payload jsonb);
    CREATE TABLE IF NOT EXISTS forecasts (location text PRIMARY KEY, payload jsonb NOT NULL);
    CREATE TABLE IF NOT EXISTS evaluations (farmer text, crop_id text, day date, prediction jsonb NOT NULL,
       outcome boolean, verified boolean default false, PRIMARY KEY(farmer,crop_id,day));
  `);
  async function get(place){
    await ready;
    const key=cell(place);
    const cache=(await sql.query('SELECT payload FROM forecasts WHERE location=$1',[key])).rows[0]?.payload;
    if((fresh(cache)&&Date.now()-cache.fetched<3*3600000)||retry.get(key)>Date.now())return cache||null;
    if(!inFlight.has(key))inFlight.set(key,(async()=>{
      try{
        const data=await fetcher(place);
        await sql.query('INSERT INTO forecasts VALUES ($1,$2) ON CONFLICT(location) DO UPDATE SET payload=excluded.payload',[key,JSON.stringify(data)]);
        return data;
      }catch(e){
        console.warn('Weather update unavailable:',e.message);
        retry.set(key,Date.now()+300000);
        return cache||null;
      }finally{inFlight.delete(key);}
    })());
    return inFlight.get(key);
  }
  return {sql,ready,get};
}
