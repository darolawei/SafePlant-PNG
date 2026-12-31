import test from 'node:test';
import assert from 'node:assert/strict';
import {CROPS} from '../src/model.js';
import {explain} from '../src/explain.js';

const history={p:.9,light:'green',n:40};
const clear={level:0,risks:['normal'],days:7};
test('Each crop explains green, caution and high risk in both languages',()=>{
  for(const crop of Object.keys(CROPS))for(const tp of [false,true]){
    for(const [r,light] of [[clear,'green'],[null,'yellow'],[{level:1,risks:['harvest']},'yellow'],[{level:2,risks:['wet']},'red']]){
      const result=explain(crop,r,{history,tp});
      assert.equal(result.light,light);
      assert.ok(result.reasons.length&&result.steps.length&&result.action);
      assert.doesNotMatch(JSON.stringify(result),/undefined|NaN/);
    }
  }
});
test('Separates a dry source from forecast rain and explains historical failures',()=>{
  const r={level:2,risks:['sustained','dry'],dryReport:'2026-12-30',rain:124,weeklyLimit:104,gap:0};
  const result=explain('cassava',r,{history});
  assert.match(result.reasons.join(' '),/reported dry/);
  assert.match(result.reasons.join(' '),/124 mm.*104 mm/);
  assert.doesNotMatch(result.reasons.join(' '),/shortage/);
  const past=explain('maize',clear,{history:{p:.4,light:'red',cause:'frost',causes:{frost:24},n:40}});
  assert.equal(past.light,'red');
  assert.match(past.reasons.join(' '),/frost exposure/);
});

import {seasonLight} from '../src/model.js';
test('Planting labels match threshold boundaries and warning overrides',()=>{
  const green={level:0,risks:['normal'],days:7};
  for(const [p,expected] of [[.449,'High risk - delay planting'],[.45,'Warning'],[.749,'Warning'],[.75,'Safe to plant (estimate)']]){
    const history={light:seasonLight(p),p,n:40,cause:'dry',causes:{dry:10}};
    assert.equal(explain('cassava',green,{history}).label,expected);
  }
  assert.equal(explain('maize',null,{history}).label,'Warning');
  assert.equal(explain('maize',{level:2,risks:['wet']},{history}).label,'High risk - delay planting');
});
