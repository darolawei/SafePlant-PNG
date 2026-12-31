import {CROPS} from './model.js';
import {plantingLight} from './outlook.js';

const wetEffects={
  cassava:'Cassava cuttings need to establish roots. Standing water can deprive those roots of oxygen and encourage rot.',
  kaukau:'Sweet potato vines can struggle to form storage roots in waterlogged soil.',
  taro:'Taro varieties differ in their tolerance of standing water. Check whether this variety is suited to wet ground.',
  yam:'In poorly drained ground, yam planting pieces and developing tubers can rot.',
  banana:'Standing water can damage banana roots and make it harder for the plant to take up nutrients.',
  maize:'In saturated soil, maize seeds can fail to emerge and young roots can run short of oxygen.',
  rice:'This check is for upland rice. Flooding can prevent young seedlings from establishing.',
  peanut:'Waterlogged soil can damage peanut roots and the pods that form underground.',
  beans:'Bean seeds can rot before emergence if the seedbed stays saturated.',
  cabbage:'Waterlogged soil can restrict cabbage root growth and slow leaf development.'
};

export function explain(crop,r,{history,short,tp=false}={}){
  const model=CROPS[crop],name=tp?model.tp:model.name;
  const light=history?plantingLight(history.light,r):['green','yellow','red'][r.level];
  const choice=(en,pidgin)=>tp?pidgin:en;
  const label=history?choice({green:'Safe to plant (estimate)',yellow:'Warning',red:'High risk - delay planting'}[light],
    {green:'I luk gut long planim',yellow:'Lukaut',red:'Bikpela hevi - wet pastaim'}[light]):choice({red:'High risk',yellow:'Caution',green:'Lower risk'}[light],
    {red:'Bikpela hevi',yellow:'Lukaut',green:'Liklik hevi'}[light]);
  const reasons=[],steps=[];
  const add=(en,pidgin)=>reasons.push(choice(en,pidgin));
  const step=(en,pidgin)=>steps.push(choice(en,pidgin));
  const has=k=>r?.risks.includes(k);
  if(!r){
    add('There is no current forecast covering this place and planting period. A favourable history alone cannot give a green light.',
      'Nupela ripot bilong weda i no stap long dispela ples na taim.');
    step('Check the farm location and refresh the outlook within seven days of planting.','Sekim ples na weda gen klostu long taim bilong planim.');
  }
  if(has('dry')){
    if(r.dryReport)add('Water source reported dry on '+r.dryReport+'. This report triggers a high-risk warning even if rain is forecast. Young plants can wilt if their roots cannot reach moisture.',
      'Ripot bilong '+r.dryReport+' i tok wara i drai. Maski ren inap kam, ol yangpela kaikai inap drai.');
    if(r.gap>0)add('The estimated water shortage for '+name+' is '+r.gap+' mm over '+r.days+' days before counting water stored in the soil.',
      name+' inap sot long '+r.gap+' mm wara long '+r.days+' de. Dispela i no kaunim wara insait long graun.');
    step('Check moisture at root depth and confirm a reliable water supply.','Sekim wara klostu long rop bilong kaikai na painim gutpela wara.');
  }
  if(has('wet')||has('sustained')){
    if(r.floodReport)add('Flooding was reported on '+r.floodReport+'.','Ripot bilong tait wara long '+r.floodReport+'.');
    else if(has('sustained'))add('The forecast is '+r.rain+' mm in seven days. The provisional weekly rainfall threshold for '+name+' is about '+r.weeklyLimit+' mm. This raises a caution about drainage.',
      'Ren inap kamap '+r.rain+' mm long 7 de. Mak bilong lukaut long '+name+' em '+r.weeklyLimit+' mm.');
    else add('At least one forecast day reaches the heavy-rain threshold for this soil and drainage setting.',
      'Bikpela ren inap kam long wanpela de o moa.');
    add(wetEffects[crop],'Sapos wara i sanap long graun, '+name+' inap kisim hevi long gro.');
    step('Look for standing water after rain and check that excess water can drain away.','Sekim sapos wara i sanap long gaden na opim rot bilong wara.');
  }
  if(has('frost')){
    add('The forecast low is '+r.low+'°C. Cold can damage tender shoots and slow growth.','Kol inap kamap '+r.low+'°C na bagarapim yangpela kaikai.');
    step('Check local overnight temperatures and frost warnings.','Sekim kol long nait na tok lukaut.');
  }
  if(has('heat')){
    add('The forecast high is '+r.high+'°C. Young plants can lose water quickly and wilt.','San inap kamap '+r.high+'°C na yangpela kaikai inap drai.');
    step('Check soil moisture and watch for wilting.','Sekim graun na lukim sapos lip i slek.');
  }
  if(has('harvest')){
    add('The planned harvest is within seven days. This reminder is based on your harvest date.','Taim bilong kisim kaikai i klostu pinis.');
    step('Check maturity against the variety you planted.','Lukim sapos kaikai i redi.');
  }
  if(history){
    if(history.p<.75){
      const cause=history.cause;
      const problem={dry:'too little water for growth',wet:'prolonged wet conditions',frost:'frost exposure'}[cause];
      const count=history.causes[cause];
      add('Only '+Math.round(history.p*history.n)+' of '+history.n+' simulated seasons met the crop criteria. The most frequent issue was '+problem+' ('+count+' seasons).',
        'Long '+history.n+' yia model i sekim, '+count+' yia i gat hevi long '+({dry:'sot long wara',wet:'planti ren',frost:'kol'}[cause])+'.');
      if(!has(cause)&&!(cause==='wet'&&has('sustained'))){
        add({dry:'A shortfall can slow root and leaf growth.',wet:wetEffects[crop],frost:'Frost can damage new shoots.'}[cause],
          'Dispela inap mekim '+name+' i no gro gut.');
      }
      step('Compare another planting date or ask an advisor about this site.','Sekim narapela de bilong planim o askim edvaisa.');
    }
    if(history.beyond)add('The planting date is beyond the seasonal model horizon.','De bilong planim i stap longwe tumas long model.');
    if(short){
      add('You allowed '+short+' days. The model expects about '+model.days+' days for '+name+', so the crop may be immature at harvest.',
        'Yu makim '+short+' de tasol. '+name+' i nidim klostu '+model.days+' de.');
      step('Check the harvest date for your variety.','Sekim gut de bilong kisim kaikai.');
    }
  }
  if(light==='green'){
    add('No weather or recent field warning was triggered for '+name+' over the '+r.days+' forecast days.'+(history?' At least 75% of simulated seasons also met the crop criteria.':''),
      'I no gat tok lukaut bilong '+name+' long '+r.days+' de.');
    step('Check the soil and local warnings before planting. Conditions can change.','Sekim graun na tok lukaut pastaim. Weda inap senis.');
  }
  const action=history?choice({
    red:'Consider delaying planting until you have checked the risks below with an advisor.',
    yellow:'Check the concern below before deciding whether to plant.',
    green:'Conditions look favourable for planting. A good harvest is still uncertain.'
  }[light],{
    red:'Wet liklik. Toktok wantaim edvaisa pastaim.',
    yellow:'Sekim dispela hevi pastaim.',
    green:'I luk gut long planim. Sekim gaden pastaim.'
  }[light]):'';
  return {light,label,name,reasons,steps,action};
}
