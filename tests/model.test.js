import test from 'node:test';
import assert from 'node:assert/strict';
import {BUNDLED,MAP,CROPS,analyse,alternatives,addDays} from '../src/model.js';

test('Original prediction model produces a repeatable traffic-light result',()=>{
  const q={crop:'kaukau',province:'Western',water:'rain',plant:'2026-12-31',harvest:addDays('2026-12-31',CROPS.kaukau.days)};
  const r=analyse(BUNDLED,q);
  assert.deepEqual(r,analyse(BUNDLED,q));
  assert.ok(['red','yellow','green'].includes(r.light));
  assert.ok(r.p>=0&&r.p<=1);
  assert.ok(r.months.length>0);
  assert.ok(Array.isArray(alternatives(BUNDLED,q).crops));
});
test('The original PNG provinces and map data are available',()=>{
  assert.equal(Object.keys(BUNDLED.provinces).length,22);
  assert.ok(MAP.provinces.length>=20);
});
