import {CROPS,addDays} from './model.js';
import {pngDate,assess,fresh,guidance,latestReport} from './outlook.js';

// Local nearest-example intent classification. Only calculated facts are used in answers.
const examples={
  harvest:['harvest picking maturity ready collect','kisim kaikai redi kamaut kisim wanem taim'],
  rain:['rain rainfall wet heavy rain flooding rain forecast','ren bikpela ren wara tait'],
  climate:['weather heat cold wind temperature humidity frost hot','weda san kol ples hat'],
  water:['water soil moisture irrigation drought dry stress garden','wara graun drai gaden'],
  plant:['plant planting grow sow timing risk start crop','planim gro nau gaden kaikai'],
  advisor:['pest disease spray chemicals insects fertiliser leaves','sik binatang marasin lip']
};
const words=q=>new Set(q.toLowerCase().match(/[a-z]+/g)||[]);
const corpus=Object.entries(examples).flatMap(([intent,items])=>items.map(item=>({intent,tokens:words(item)})));
export function classify(q){
  const tokens=words(q);
  let best=0,chosen='advisor';
  for(const {intent,tokens:sample} of corpus){
    const matches=[...sample].filter(t=>tokens.has(t)).length;
    if(intent==='advisor'&&matches)return intent;
    const score=matches/Math.sqrt(sample.size*Math.max(1,tokens.size));
    if(score>best){best=score;chosen=intent;}
  }
  return chosen;
}
export function answerQuestion(q,key,farm,me,tp){
  const intent=classify(q),w=farm.weather,today=pngDate();
  if(intent==='advisor')return tp?'Askim edvaisa long dispela samting.':'Please send this question to an advisor. I cover planting, water, harvest dates and weather.';
  if(!fresh(w))return tp?'Nupela ripot bilong weda i no stap.':'The forecast is missing or expired. Ask your advisor.';
  if(/next week|neks wik|month|mun bihain|next year/i.test(q))return tp?'Mi gat weda bilong 7 de tasol.':'Only the next seven days are covered. Use the historical check for later dates.';
  const registered=farm.crops.filter(c=>c.crop===key).sort((a,b)=>a.harvest.localeCompare(b.harvest));
  if(intent==='harvest'){
    if(!registered.length)return tp?'Rejistaim kaikai pastaim.':'Register your crop to see its planned harvest date.';
    return (tp?'De bilong kisim kaikai: ':'Planned harvest dates: ')+registered.map(c=>c.harvest).join(', ')+(tp?'. Sekim kaikai pastaim.':'. Check maturity in the field.');
  }
  const existing=intent==='plant'?null:registered.find(c=>c.forecast);
  const proposed={crop:key,plant:today,harvest:addDays(today,CROPS[key].days),province:farm.province,water:me.water};
  const r=existing?.forecast||assess(w,farm.place,proposed,me,latestReport(farm.reports||[],proposed));
  const head=(tp?CROPS[key].tp:CROPS[key].name)+' · '+(existing?existing.plant:tp?'Planim nau':'Planting today')+' · ';
  let facts=r.rain+' mm '+(tp?'ren long ':'rain over ')+r.days+(tp?' de. ':' days. ');
  if(intent==='water')facts+=(tp?'Wara i sot klostu ':'Estimated shortfall before soil reserves: ')+r.gap+' mm. ';
  if(intent==='climate')facts+=r.low+'–'+r.high+' °C. ';
  if(intent==='rain'){
    const wettest=w.days.reduce((a,b)=>a.rain>=b.rain?a:b);
    if(wettest.rain>0)facts+=(tp?'Bikpela ren moa ':'Wettest forecast day: ')+wettest.date+' ('+wettest.rain+' mm). ';
  }
  return head+facts+guidance(r,tp);
}
