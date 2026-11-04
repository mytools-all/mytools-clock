import test from 'node:test';
import assert from 'node:assert/strict';
import {Window} from 'happy-dom';
import {readFileSync} from 'node:fs';
import {createClock} from '../app.mjs';
import {initialState} from '../model.mjs';
async function setup(saved=null){
  const window=new Window({url:'http://localhost/'});const doc=window.document;
  doc.write(readFileSync(new URL('../index.html',import.meta.url),'utf8').replace(/<script[\s\S]*?<\/script>/g,''));
  let value=structuredClone(saved),fail='',now=new Date(2026,10,4,9,0);const calls=[];
  const api={onPluginReady(){},async call(id,args){calls.push({id,args});if(id===fail)throw Error('模拟拒绝');if(id==='storage.get')return structuredClone(value);if(id==='storage.set'){value=structuredClone(args.value);return null;}if(id==='fs.exporttext')return {path:'test.xml'};}};
  const app=createClock(doc,api,()=>now);await app.load();
  return {window,doc,app,calls,setTime(v){now=v;},setFail(v){fail=v;},get saved(){return value;},async flush(){await new Promise(resolve=>setTimeout(resolve,0));}};
}
const submit=(s,id)=>s.doc.querySelector(id).dispatchEvent(new s.window.Event('submit',{bubbles:true,cancelable:true}));
test('punch in, punch out and reload preserve a full pair and totals',async t=>{
 const s=await setup();t.after(()=>{s.app.dispose();s.window.close();});s.doc.querySelector('#punch-in').click();await s.flush();assert.equal(s.saved.records.length,1);assert.equal(s.saved.records[0].end,null);assert.match(s.doc.querySelector('#prediction').textContent,/17:00/);assert.equal(s.doc.querySelector('#punch-in').disabled,true);
 s.setTime(new Date(2026,10,4,17,0));s.app.tick();s.doc.querySelector('#punch-out').click();await s.flush();assert.equal(s.saved.records[0].end,'2026-11-04T17:00');assert.match(s.doc.querySelector('#total').textContent,/8 小时/);await s.app.load();assert.equal(s.app.store.state.records.length,1);
});
test('record edit escapes notes, failed save preserves draft, delete requires confirmation',async t=>{
 const s=await setup();t.after(()=>{s.app.dispose();s.window.close();});s.doc.querySelector('#record-end').value='2026-11-04T18:00';s.doc.querySelector('#record-note').value='<img src=x onerror=alert(1)>';s.setFail('storage.set');submit(s,'#record-form');await s.flush();assert.equal(s.saved,null);assert.match(s.doc.querySelector('#status').textContent,/模拟拒绝/);assert.match(s.doc.querySelector('#record-note').value,/<img/);
 s.setFail('');submit(s,'#record-form');await s.flush();assert.equal(s.saved.records.length,1);assert.equal(s.doc.querySelector('#records img'),null);s.doc.querySelector('.danger').click();assert.equal(s.saved.records.length,1);s.doc.querySelector('#confirm-action').click();await s.flush();assert.equal(s.saved.records.length,0);
});
test('JSON import previews before saving and export uses declared file capability',async t=>{
 const s=await setup();t.after(()=>{s.app.dispose();s.window.close();});const incoming={...initialState(),records:[{id:'import',start:'2026-11-04T09:00',end:'2026-11-04T17:00',note:'导入'}]};
 const file=new s.window.File([JSON.stringify({kind:'mytools-clock',version:1,state:incoming})],'clock.json',{type:'application/json'});const input=s.doc.querySelector('#import-file');Object.defineProperty(input,'files',{value:[file]});input.dispatchEvent(new s.window.Event('change'));await s.flush();assert.equal(s.saved,null);assert.equal(s.doc.querySelector('#confirm-dialog').open,true);s.doc.querySelector('#confirm-action').click();await s.flush();assert.equal(s.saved.records[0].id,'import');s.doc.querySelector('#export-format').value='excel';s.doc.querySelector('#export').click();await s.flush();const exported=s.calls.find(c=>c.id==='fs.exporttext');assert.equal(exported.args.name,'打卡-统计.xml');assert.match(exported.args.content,/<Workbook/);
});
test('bad storage disables all write actions; retry can recover',async t=>{
 const window=new Window({url:'http://localhost/'});t.after(()=>window.close());window.document.write(readFileSync(new URL('../index.html',import.meta.url),'utf8').replace(/<script[\s\S]*?<\/script>/g,''));let bad=true;
 const app=createClock(window.document,{onPluginReady(){},async call(){return bad?{version:999}:null;}});t.after(()=>app.dispose());
 await assert.rejects(app.load(),/数据无效/);assert.equal(window.document.querySelector('#punch-in').disabled,true);bad=false;await app.load();assert.equal(window.document.querySelector('#punch-in').disabled,false);
});

test('sidebar persists simple/complex mode and enforces fixed checkout on the real action',async t=>{
 const s=await setup();t.after(()=>{s.app.dispose();s.window.close();});assert.equal(s.doc.body.dataset.view,'simple');s.doc.querySelector('#open-settings').click();s.doc.querySelector('#setting-view').value='complex';s.doc.querySelector('#setting-rule').value='fixed';s.doc.querySelector('#setting-time').value='18:00';submit(s,'#settings-form');await s.flush();assert.equal(s.saved.viewMode,'complex');assert.equal(s.saved.ruleMode,'fixed');assert.equal(s.doc.body.dataset.view,'complex');s.doc.querySelector('#punch-in').click();await s.flush();s.setTime(new Date(2026,10,4,17,59));s.app.tick();assert.equal(s.doc.querySelector('#punch-out').disabled,true);await s.doc.querySelector('#punch-out').onclick(new s.window.Event('click'));assert.equal(s.saved.records[0].end,null);assert.match(s.doc.querySelector('#status').textContent,/尚未达到/);s.setTime(new Date(2026,10,4,18,0));s.app.tick();assert.equal(s.doc.querySelector('#punch-out').disabled,false);s.doc.querySelector('#punch-out').click();await s.flush();assert.equal(s.saved.records[0].end,'2026-11-04T18:00');await s.app.load();assert.equal(s.doc.body.dataset.view,'complex');
});
