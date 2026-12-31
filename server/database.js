import { BUNDLED, CROPS, addDays } from '../src/model.js';
export function seed(today){
  const d = n => addDays(today(), n);
  const rows = [
   ['Sample: Kila','Western','Daru','cassava',-90,'river','dry','drought'],['Sample: Maria','Western','Balimo','taro',-140,'rain','dry','drought'],
   ['Sample: Joseph','Western','Kiunga','banana',-200,'river','low','water'],['Sample: Ruth','Western','Lake Murray','kaukau',-60,'well','dry','drought'],
   ['Sample: Peter','Western','Morehead','yam',-120,'rain','dry','water'],['Sample: Anna','Central','Rigo','maize',-40,'rain','low','drought'],
   ['Sample: John','Central','Kairuku','peanut',-30,'well','low','water'],['Sample: Grace','Enga','Wabag','kaukau',-80,'rain','low','frost'],
   ['Sample: Michael','Chimbu','Gumine','kaukau',-50,'rain','ok',null],['Sample: Lucy','Morobe','Markham','maize',-20,'river','ok',null],
   ['Sample: David','Madang','Bogia','taro',-100,'rain','ok',null],['Sample: Sarah','Milne Bay','Alotau','yam',-70,'rain','low','drought']];
  const db = {farmers:{}, crops:[], concerns:[], grants:[], budget:500000};
  rows.forEach(([name,province,village,crop,off,water,level,type],i) => {
    const id = 'demo'+i;
    db.farmers[id] = {id, name, province, village, water, litres:40+i*10, ha:.5, phone:''};
    db.crops.push({id:'c'+i, farmer:id, crop, plant:d(off), harvest:d(off+CROPS[crop].days), province, water});
    if (type) db.concerns.push({id:'k'+i, farmer:id, province, crop, type, water:level, at:d(-(i%6)-1), reply:'',
      text: type==='frost' ? 'Frost in the early morning is burning the leaves.' : 'No good rain for weeks and the garden is drying.'});
  });
  return db;
}
export function applySync(db, req, today){
  db.farmers[req.me.id] = {...req.me, secret:undefined};
  for (const item of req.outbox) {
    const list = item.kind==='crop' ? db.crops : db.concerns;
    const row = {...item.data, farmer:req.me.id};
    const i = list.findIndex(x => x.id===row.id && x.farmer===row.farmer);
    if (item.remove) { if (i>=0) list.splice(i,1); }
    else if (i<0) list.push(row);
  }
  return {model:BUNDLED,
    concerns: db.concerns.filter(c=>c.farmer===req.me.id),
    grants: db.grants.filter(g=>g.farmer===req.me.id || (!g.farmer && g.province===req.me.province))};
}
