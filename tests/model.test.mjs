import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,parseState,saveRecord,minute,period,statistics,earliest} from '../model.mjs';
import {exportRecords,readImport,mergeRecords} from '../transfer.mjs';
import {createStore} from '../storage.mjs';
const record=(id,start,end)=>({id,start,end,note:'测试 <备注> | =1+1'});
const state=()=>({...initialState(),records:[record('a','2026-11-04T09:00','2026-11-04T12:00'),record('b','2026-11-04T13:00','2026-11-04T18:00')]});
test('earliest checkout includes remaining work, breaks and overnight shifts',()=>{assert.equal(earliest('2026-11-04T09:00',480,0,60),'2026-11-04T18:00');assert.equal(earliest('2026-11-04T13:00',480,180),'2026-11-04T18:00');assert.equal(earliest('2026-11-04T22:00',480),'2026-11-05T06:00');assert.equal(earliest('2026-11-04T13:00',480,600),'2026-11-04T13:00');});
test('rejects invalid dates, overlaps, duplicate IDs and multiple open pairs',()=>{assert.throws(()=>minute('2026-02-30T09:00'));assert.throws(()=>minute('2026-11-04T24:00'));const s=state();assert.throws(()=>saveRecord(s,record('c','2026-11-04T11:00','2026-11-04T14:00')));assert.throws(()=>parseState({...s,records:[s.records[0],s.records[0]]}));assert.throws(()=>parseState({...s,records:[record('x','2026-11-04T09:00',null),record('y','2026-11-05T09:00',null)]}));assert.equal(s.records.length,2);});
test('multi-pair days exclude lunch gaps and incomplete records',()=>{const s=state();s.records.push(record('c','2026-11-05T09:00',null));const stats=statistics(s,period('month','2026-11-04'));assert.equal(stats.totalMinutes,480);assert.equal(stats.pairs,2);assert.equal(stats.pending,1);});
test('overnight records split exactly at day and month boundaries',()=>{const s={...initialState(),records:[record('x','2026-10-31T22:00','2026-11-01T06:00')]};assert.equal(statistics(s,period('month','2026-10-10')).totalMinutes,120);assert.equal(statistics(s,period('month','2026-11-10')).totalMinutes,360);assert.equal(statistics(s,period('custom','2026-11-01','2026-10-31','2026-11-01')).totalMinutes,480);});
test('Monday weeks, quarters, leap years and invalid ranges',()=>{assert.equal(period('week','2026-11-08').start,minute('2026-11-02T00:00'));assert.equal(period('quarter','2026-12-31').end,minute('2027-01-01T00:00'));assert.equal(period('year','2024-02-29').end-period('year','2024-02-29').start,366*1440);assert.throws(()=>period('custom','2026-11-01','2026-11-05','2026-11-01'));});
test('JSON backup roundtrip, idempotent merge and foreign backups',()=>{const s=state();const imported=readImport(exportRecords(s,'json',period('day','2026-11-04')).content);assert.deepEqual(imported,s);assert.deepEqual(mergeRecords(s,imported),s);assert.throws(()=>readImport('{"kind":"mytools-calendar","version":1}'));assert.throws(()=>readImport('null'));});
test('Excel uses string cells and exports correct range statistics',()=>{const range=period('day','2026-11-04');assert.match(exportRecords(state(),'excel',range).content,/&lt;备注&gt;/);assert.doesNotMatch(exportRecords(state(),'excel',range).content,/ss:Formula/);assert.match(exportRecords(state(),'md',range).content,/480/);});
test('failed writes retain memory; failed reads prevent writes',async()=>{let fail=false;const store=createStore(async(id)=>{if(fail)throw Error('拒绝');return id==='storage.get'?state():null;});await store.load();fail=true;await assert.rejects(store.save({...state(),targetMinutes:420}));assert.equal(store.state.targetMinutes,480);const bad=createStore(async()=>{throw Error('读失败');});await assert.rejects(bad.load());await assert.rejects(bad.save(state()));});

test('checkout guard blocks early duration punches and opens at the exact threshold',async()=>{
 const {checkoutStatus,checkoutRecord}=await import('../model.mjs');const s={...state(),records:[record('a','2026-11-04T09:00','2026-11-04T12:00'),record('b','2026-11-04T13:00',null)]};
 assert.equal(checkoutStatus(s,'2026-11-04T17:59').allowed,false);assert.throws(()=>checkoutRecord(s,'2026-11-04T17:59'),/尚未达到/);assert.equal(checkoutStatus(s,'2026-11-04T18:00').allowed,true);assert.equal(checkoutRecord(s,'2026-11-04T18:00').records[1].end,'2026-11-04T18:00');assert.equal(checkoutStatus(s,'2026-11-04T17:00').todayMinutes,420);
});
test('fixed-time mode blocks before 18:00 and accepts at 18:00 regardless of target hours',async()=>{
 const {checkoutStatus}=await import('../model.mjs');const s={...initialState(),ruleMode:'fixed',fixedTime:'18:00',targetMinutes:1440,records:[record('x','2026-11-04T09:00',null)]};assert.equal(checkoutStatus(s,'2026-11-04T17:59').allowed,false);assert.equal(checkoutStatus(s,'2026-11-04T18:00').allowed,true);
});
test('old settings migrate without losing records and invalid settings are rejected',()=>{
 const legacy={version:1,targetMinutes:420,records:state().records};const migrated=parseState(legacy);assert.equal(migrated.viewMode,'complex');assert.equal(migrated.ruleMode,'duration');assert.equal(migrated.targetMinutes,420);assert.equal(migrated.records.length,2);assert.throws(()=>parseState({...initialState(),fixedTime:'25:00'}));
});
