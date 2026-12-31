import {CROPS,WATER,DAY,addDays} from './model.js';

// Named reference points, not estimated farm coordinates.
export const towns={
 Western:['Daru',-9.08,143.21],Gulf:['Kerema',-7.96,145.77],Central:['Kwikila',-9.82,147.66],
 'National Capital District':['Port Moresby',-9.47,147.16],'Milne Bay':['Alotau',-10.31,150.45],
 Northern:['Popondetta',-8.77,148.24],'Southern Highlands':['Mendi',-6.15,143.65],Hela:['Tari',-5.85,142.95],
 Enga:['Wabag',-5.49,143.72],'Western Highlands':['Mount Hagen',-5.86,144.23],Jiwaka:['Minj',-5.91,144.69],
 Chimbu:['Kundiawa',-6.02,144.97],'Eastern Highlands':['Goroka',-6.08,145.39],Morobe:['Lae',-6.73,147],
 Madang:['Madang',-5.22,145.8],'East Sepik':['Wewak',-3.55,143.63],Sandaun:['Vanimo',-2.68,141.3],
 Manus:['Lorengau',-2.02,147.27],'New Ireland':['Kavieng',-2.58,150.81],'East New Britain':['Kokopo',-4.35,152.27],
 'West New Britain':['Kimbe',-5.55,150.14],'North Solomons':['Buka',-5.43,154.67]
};
export const pngDate=(now=Date.now())=>new Date(now+10*3600000).toISOString().slice(0,10);
export const fresh=(weather,now=Date.now())=>!!weather && now>=weather.fetched && now-weather.fetched<6*3600000 && weather.days[0]?.date===pngDate(now);
export function locationFor(farm,province){
  const [town,lat,lon]=towns[province];
  return farm?.province===province ? farm : {label:town+' reference',province,lat,lon,soil:'unknown',drainage:'unknown'};
}
export const cell=place=>[place.lat.toFixed(2),place.lon.toFixed(2)].join(',');
export const riskLabels={dry:['Water stress','Check soil at root depth and confirm your water supply before planting.','Graun i ken drai. Sekim graun na wara pastaim.'],
 sustained:['High weekly rainfall','Check drainage. The seven-day rain total exceeds the provisional weekly limit for this crop.','Sekim rot bilong wara. Bikpela ren long dispela wik.'],
 wet:['Heavy rain','Inspect drainage and low areas. Ask an advisor about waterlogging.','Bikpela ren. Sekim rot bilong wara.'],
 frost:['Cold nights','Check local minimum temperatures and ask an advisor about frost exposure.','Nait i kol. Askim edvaisa long kol.'],
 heat:['Hot days','Check young plants for wilting and review water availability.','Bikpela san. Sekim ol yangpela kaikai na wara.'],
 normal:['Lower concern','Check the soil and local warnings before planting.','Sekim graun na tok lukaut pastaim.'],
 harvest:['Harvest approaching','Check maturity against your variety and planned harvest date.','Sekim sapos kaikai i redi long kamaut.']};

// Screening rules for the prototype. No fitted yield or disaster probabilities.
export function assess(weather,place,crop,farmer={},observation=null,now=Date.now()){
  if(!fresh(weather,now)||crop.province!==place.province)return null;
  const today=pngDate(now);
  if(crop.harvest<today||crop.plant>addDays(today,6))return null;
  const days=weather.days.filter(d=>d.date>=crop.plant&&d.date<=crop.harvest);
  if(!days.length)return null;
  const age=(Date.parse(today)-Date.parse(crop.plant))/DAY;
  const remaining=(Date.parse(crop.harvest)-Date.parse(today))/DAY;
  const stage=age<0?'Planned':remaining<=7?'Near harvest':age<CROPS[crop.crop].days*.2?'Establishing':'Growing';
  const demand=days.reduce((n,d)=>n+d.et,0)*CROPS[crop.crop].kc*(stage==='Establishing'?.75:1);
  const rain=days.reduce((n,d)=>n+d.rain,0);
  const supply=WATER[crop.water].mm;
  const irrigation=days.length*(Number(farmer.ha)>0&&Number(farmer.litres)>0?Math.min(supply,+farmer.litres/(10000*farmer.ha)):supply);
  const recent=observation?.at>=addDays(today,-3)&&observation?.at<=today?observation:null;
  const deficit=Math.max(0,demand-.8*rain-irrigation);
  const dry=recent?.water==='dry'||(deficit>demand*.45&&
    (weather.previousRain<15||weather.moisture!=null&&weather.moisture<.16||place.soil==='sand'||recent?.water==='low'));
  const risks=[];
  if(days.some(d=>d.low<=2)&&CROPS[crop.crop].frost)risks.push('frost');
  const dailyLimit=place.drainage==='poor'||place.soil==='clay'?25:40;
  const peak=Math.max(...days.map(d=>d.rain));
  if(peak>=dailyLimit||recent?.type==='flood')risks.push('wet');
  // The historical model uses monthly rainfall equivalents. A full week
  // above that rate merits a drainage check, not a flood prediction.
  const weeklyLimit=CROPS[crop.crop].wet*7/30.4;
  if(!risks.includes('wet')&&days.length===7&&rain>weeklyLimit)risks.push('sustained');
  if(dry)risks.push('dry');
  if(days.some(d=>d.high>=35))risks.push('heat');
  if(remaining<=7)risks.push('harvest');
  if(!risks.length)risks.push('normal');
  const level=risks.some(r=>['wet','dry','frost'].includes(r))?2:risks[0]==='normal'?0:1;
  return {area:place.label,fetched:weather.fetched,peak,dailyLimit,reportDate:recent?.at,stage,days:days.length,risks,level,rain:Math.round(rain),demand:Math.round(demand),gap:Math.round(deficit),
    low:Math.min(...days.map(d=>d.low)),high:Math.max(...days.map(d=>d.high)),reported:!!recent,dryReport:recent?.water==='dry'?recent.at:null,floodReport:recent?.type==='flood'?recent.at:null,weeklyLimit:Math.round(weeklyLimit)};
}
export function guidance(r,tp=false){
  const messages=r.risks.map(k=>riskLabels[k][tp?2:1]);
  if(r.dryReport)messages.unshift((tp?'Ripot bilong wara i drai: ':'Water source reported dry on ')+r.dryReport+'.');
  if(r.floodReport)messages.unshift((tp?'Ripot bilong tait wara: ':'Flood reported on ')+r.floodReport+'.');
  return messages.join(' ');
}


export function latestReport(reports,crop){
  return reports.filter(c=>c.crop===crop.crop&&c.province===crop.province&&(!crop.farmer||c.farmer===crop.farmer))
    .reduce((last,c)=>!last||c.at>=last.at?c:last,null);
}

export function liveCheck(farm,crop,me,reports=[],now=Date.now()){
  if(!farm||farm.id!==me.id||farm.province!==me.province)return null;
  const area=crop.province===farm.province?farm:farm.otherAreas?.[crop.province];
  if(!area)return null;
  return assess(area.weather,area.place,crop,me,latestReport(reports,crop),now);
}

// A favourable season cannot override an immediate hazard or missing forecast.
export function plantingLight(historical,live){
  if(historical==='red'||live?.level===2)return 'red';
  if(historical!=='green'||live?.level!==0)return 'yellow';
  return 'green';
}
