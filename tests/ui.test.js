import {JSDOM} from 'jsdom';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'vite';
import {pngDate} from '../src/outlook.js';
import {addDays} from '../src/model.js';
import {seed} from '../server/database.js';

const day=pngDate();
const demo=seed(()=>day);
const farm={id:'demo0',name:'Kila',province:'Western',reports:[{crop:'cassava',province:'Western',water:'dry',at:day}],place:{label:'Daru',lat:-9.08,lon:143.21,province:'Western'},crops:[],weather:{fetched:Date.now(),elevation:4,humidity:70,moisture:.22,days:Array.from({length:7},(_,i)=>({date:addDays(day,i),rain:18,et:5,low:20,high:30}))}};
const bundle=await build({configFile:false,logLevel:'silent',build:{write:false}});
const code=bundle.output.find(chunk=>chunk.type==='chunk').code;
for(const role of ['farmer','admin'])test('Dashboard interaction for '+role,async()=>{
  const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost:3000/',runScripts:'outside-only',pretendToBeVisual:true});
  const w=dom.window,doc=w.document,errors=[];
  w.addEventListener('error',e=>errors.push(e.message));
  w.matchMedia=()=>({matches:false});
  w.HTMLElement.prototype.scrollIntoView=()=>{};
  const calls=[];
  const monitored=[1,2].map(level=>({...farm,id:'farm'+level,name:level===2?'Maria':'Kila',
    crops:[{id:'c'+level,crop:'cassava',province:level===2?'Western':'Central',forecast:{
      low:18,gap:0,demand:25,area:'Reference',stage:'Growing',fetched:Date.now(),days:7,rain:31,level,
      risks:level===2?['wet']:['heat'],high:36
    }}]}));
  const note={by:'Advisor',province:'Western',at:Date.now()};
  w.fetch=async(path,opts)=>{
    calls.push(path);
    const data={
      '/api/login':{role,token:'test',name:'Demo',...(role==='admin'?{db:demo}:{me:demo.farmers.demo0,crops:[]})},
      '/api/admin/data':demo,
      '/api/chat':[],
      '/api/sync':{concerns:[],grants:[]},
      '/api/monitor':{farm:{...farm,crops:monitored.flatMap(f=>f.crops)},farms:monitored,due:[],bulletins:[{...note,id:'n',title:'Farm update',filename:'report.pdf',source:'https://dal.gov.pg/',text:'Public notice'}],actions:[{...note,id:'s',farmer:'farm2',text:'Private follow-up'}],verified:0,hits:0}
    }[path];
    return {ok:true,json:async()=>data};
  };
  const tick=()=>new Promise(r=>setTimeout(r,80));
  try{
    w.eval(code);
    if(role==='admin')doc.querySelectorAll('.roleChoice button')[1].click();
    await tick();
    doc.querySelector('[name=email]').value='test@example.org';
    doc.querySelector('[name=password]').value='example test password';
    doc.querySelector('.submitAccount').click();
    await tick();
    assert.ok(doc.querySelector('.outlook'),JSON.stringify([errors,calls]));
    if(role==='farmer'){
      assert.equal(doc.querySelectorAll('.week i').length,7);
      const bell=doc.querySelector('.farmBell');
      bell.click();
      await tick();
      const inbox=doc.querySelector('#farmInbox');
      assert.equal(inbox.querySelectorAll('.farmIssue').length,2);
      assert.match(inbox.querySelector('.issueBadge').textContent,/High risk/);
      assert.match(inbox.querySelector('.issueAction').textContent,/standing water/);
      inbox.querySelector('summary').click();
      assert.ok(inbox.querySelector('details').open);
      assert.doesNotMatch(inbox.textContent,/undefined|NaN|Public notice/);
      inbox.querySelectorAll('.farmSwitch button')[1].click();
      await tick();
      assert.match(inbox.textContent,/Public notice/);
      assert.match(inbox.textContent,/Download report.pdf/);
      assert.equal(inbox.querySelector('a').hostname,'dal.gov.pg');
      assert.doesNotMatch(inbox.textContent,/Private follow-up/);
      bell.click();
      await tick();
      assert.equal(doc.querySelector('#farmInbox'),null);
      const select=doc.querySelector('#checkForm select[name=crop]');
      select.value='cassava';
      select.dispatchEvent(new w.Event('change',{bubbles:true}));
      doc.querySelector('#checkForm button').click();
      await tick();
      assert.ok(doc.querySelector('#result .verdict.red'));
      assert.match(doc.querySelector('#result').textContent,/Water source reported dry/);
      assert.match(doc.querySelector('#result').textContent,/High weekly rainfall/);
      assert.match(doc.querySelector('#result .whyRisk').textContent,/Cassava cuttings/);
      assert.match(doc.querySelector('#result .whyRisk').textContent,/What to check next/);
      const source=doc.querySelector('#result .ratingSource').textContent;
      assert.match(source,/Open-Meteo/);
      assert.match(source,/1979 - 2025/);
      assert.match(source,/45%/);
      assert.match(source,/75%/);
      assert.doesNotMatch(source,/undefined|NaN/);
      assert.match(doc.querySelector('#result h2').textContent,/High risk - delay planting/);
      doc.querySelector('[data-t=report]').click();
      assert.ok(doc.querySelector('[name=attachment]'));
    }else{
      assert.ok(doc.querySelector('.fieldMap path'));
      assert.ok(!doc.querySelector('#checkForm'));
      doc.querySelector('.fieldDesk button[aria-expanded]').click();
      await tick();
      const panel=doc.querySelector('.advisorAlerts');
      assert.equal(panel.querySelectorAll('.alertEntry').length,2);
      assert.match(panel.querySelector('.alertEntry summary').textContent,/High riskMaria/);
      panel.querySelector('summary').click();
      assert.ok(panel.querySelector('.alertEntry').open);
      panel.querySelector('input[type=checkbox]').click();
      await tick();
      assert.equal(panel.querySelectorAll('.alertEntry').length,1);
      const filter=panel.querySelector('select');
      filter.value='Central';
      filter.dispatchEvent(new w.Event('change',{bubbles:true}));
      await tick();
      assert.ok(panel.querySelector('.alertEmpty'));
      filter.value='';
      filter.dispatchEvent(new w.Event('change',{bubbles:true}));
      panel.querySelectorAll('.alertTabs button')[1].click();
      await tick();
      assert.match(panel.textContent,/Public notice/);
      panel.querySelector('.draftLine button').click();
      await tick();
      const audience=panel.querySelector('.composeNotice select');
      audience.value='all';
      audience.dispatchEvent(new w.Event('change',{bubbles:true}));
      await tick();
      panel.querySelector('.composeNotice .primary').click();
      await tick();
      assert.match(panel.querySelector('.noticePreview').textContent,/All farmers in SafePlant/);
      assert.match(panel.querySelector('.noticePreview a').href,/dal.gov.pg/);
      assert.doesNotMatch(panel.textContent,/Private follow-up/);
      panel.querySelectorAll('.alertTabs button')[2].click();
      await tick();
      assert.match(panel.textContent,/Private follow-up/);
      assert.doesNotMatch(panel.textContent,/Public notice/);
    }
    assert.deepEqual(errors,[]);
  }finally{dom.window.close();}
});
