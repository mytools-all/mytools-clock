import {dayKey,localStamp,minute,stamp,parseState,saveRecord,period,statistics,earliest,duration,checkoutStatus,checkoutRecord} from './model.mjs';
import {createStore} from './storage.mjs';
import {exportRecords,readImport,mergeRecords} from './transfer.mjs';

export function createClock(doc,api,now=()=>new Date()) {
  const $=s=>doc.querySelector(s);
  const call=async(id,args)=>{if(!api) throw Error('请从 MyTools 打开此插件');return api.call(id,args);};
  const store=createStore(call);let editId;let confirmAction;let initialized=false;
  const status=(text,error=false)=>{$('#status').textContent=text;$('#status').dataset.error=String(error);};
  const report=e=>status(e?.message||String(e),true);
  const action=fn=>async event=>{try{await fn(event);}catch(e){report(e);}};
  const node=(tag,text)=>{const el=doc.createElement(tag);if(text!==undefined)el.textContent=text;return el;};
  const range=()=>period($('#period').value,$('#anchor').value,$('#from').value,$('#to').value);
  function writable(){doc.querySelectorAll('[data-write]').forEach(el=>{el.disabled=!store.state||store.busy;});if(store.state){const open=store.state.records.some(r=>!r.end);$('#punch-in').disabled=store.busy||open;$('#punch-out').disabled=store.busy||!open||!checkoutStatus(store.state,localStamp(now())).allowed;}}
  function clearEdit(){editId=undefined;$('#form-title').textContent='补录打卡';$('#record-start').value=localStamp(now());$('#record-end').value='';$('#record-note').value='';}
  async function save(next){const pending=store.save(next);writable();try{await pending;render();status('已保存到本机');}finally{writable();}}
  function showConfirmation(title,text,fn){$('#confirm-title').textContent=title;$('#confirm-text').textContent=text;confirmAction=fn;$('#confirm-dialog').showModal();}
  function calculate(){$('#calc-result').textContent='—';const value=earliest($('#calc-start').value,Math.round(Number($('#target').value)*60),Number($('#completed').value),Number($('#break').value));$('#calc-result').textContent=value.replace('T',' ');}
  function render(){
    writable();if(!store.state)return;
    const state=store.state,open=state.records.find(r=>!r.end);
    doc.body.dataset.view=state.viewMode;
    renderLive(true);
    $('#current').textContent=open?'工作进行中':'尚未上班';
    const custom=$('#period').value==='custom';$('#anchor').disabled=custom;$('#from').disabled=$('#to').disabled=!custom;
    const r=range(),stats=statistics(state,r);
    $('#range-caption').textContent=`${stamp(r.start).slice(0,10)} 至 ${stamp(r.end-1).slice(0,10)}（含首尾日期，周一为每周起点）`;
    $('#total').textContent=duration(stats.totalMinutes);$('#days').textContent=String(stats.days.length);$('#pairs').textContent=String(stats.pairs);
    $('#pending').textContent=stats.pending?`${stats.pending} 条未下班记录，未计入已完成工时。`: '所有范围内记录均已成对。';
    $('#daily').replaceChildren(...stats.days.map(d=>node('span',`${d.date} · ${duration(d.minutes)}`)));
    const records=state.records.filter(record=>minute(record.start)<r.end&&(!record.end||minute(record.end)>r.start)).sort((a,b)=>b.start.localeCompare(a.start));
    $('#records').replaceChildren(...records.map(record=>{
      const row=node('div');row.className='record';const content=node('div');content.className='record-content';content.append(node('strong',record.start.replace('T',' ')+' → '+(record.end?.replace('T',' ')||'未下班')),node('p',(record.end?duration(minute(record.end)-minute(record.start)):'进行中')+(record.note?' · '+record.note:'')));
      const edit=node('button','修改');edit.dataset.write='';edit.onclick=()=>{editId=record.id;$('#form-title').textContent='修改打卡';$('#record-start').value=record.start;$('#record-end').value=record.end||'';$('#record-note').value=record.note;$('#record-start').focus();};
      const remove=node('button','删除');remove.className='danger';remove.dataset.write='';remove.onclick=()=>showConfirmation('删除打卡记录','将删除这一对打卡记录，工时统计会同步更新。',async()=>{const next=structuredClone(store.state);next.records=next.records.filter(r=>r.id!==record.id);await save(next);if(editId===record.id)clearEdit();});row.append(content,edit,remove);return row;
    }));
    if(!records.length)$('#records').append(node('p','这个范围还没有打卡记录。'));
    writable();
  }
  async function load(){if(store.busy)return;const pending=store.load();writable();try{await pending;initialized=true;$('#target').value=String(store.state.targetMinutes/60);render();status('已载入 · 修改后自动保存');}finally{writable();}}
  let lastLiveState,lastLiveMinute;
  function renderLive(force=false){
    if(!store.state)return;
    const currentMinute=localStamp(now());
    if(!force && lastLiveState===store.state && lastLiveMinute===currentMinute)return;
    lastLiveState=store.state;lastLiveMinute=currentMinute;
    const state=store.state,value=checkoutStatus(state,localStamp(now()));
    $('#today-work').textContent=duration(value.todayMinutes);
    $('#prediction').textContent=value.open?`上班 ${value.open.start.replace('T',' ')} · 最早下班 ${value.threshold.replace('T',' ')}`:(state.ruleMode==='fixed'?`固定下班时间 ${state.fixedTime}`:`每日目标 ${duration(state.targetMinutes)}`);
    $('#checkout-hint').textContent=value.open?(value.allowed?'已满足下班条件，可以下班打卡。':`还需等待 ${duration(value.remaining)}，到点后可下班打卡。`):'点击上班打卡开始记录。';
    writable();
  }
  function renderRule(){const fixed=$('#setting-rule').value==='fixed';$('#setting-hours-label').hidden=fixed;$('#setting-time-label').hidden=!fixed;$('#setting-rule-hint').textContent=fixed?'例如设置 18:00：当天 18:00 前禁止下班，到点后允许。':'累计当天已完成工时与当前这段工时，达到目标后允许下班。';}
  $('#open-settings').onclick=()=>{if(!store.state){report(Error('请先载入数据'));return;}const state=store.state;$('#setting-view').value=state.viewMode;$('#setting-rule').value=state.ruleMode;$('#setting-hours').value=String(state.targetMinutes/60);$('#setting-time').value=state.fixedTime;$('#settings-error').textContent='';renderRule();$('#settings-drawer').showModal();};
  $('#close-settings').onclick=()=>$('#settings-drawer').close();
  $('#setting-rule').onchange=renderRule;
  $('#settings-form').onsubmit=async event=>{event.preventDefault();try{const next={...store.state,viewMode:$('#setting-view').value,ruleMode:$('#setting-rule').value,targetMinutes:Math.round(Number($('#setting-hours').value)*60),fixedTime:$('#setting-time').value};await save(parseState(next));$('#target').value=String(store.state.targetMinutes/60);$('#settings-drawer').close();}catch(e){$('#settings-error').textContent=e.message;report(e);}};
  let timer;
  function startTimer(){if(timer===undefined)timer=doc.defaultView?.setInterval(()=>{try{renderLive();}catch(e){report(e);}},1000);}
  function dispose(){if(timer!==undefined)doc.defaultView?.clearInterval(timer);timer=undefined;}
  startTimer();api?.onPluginOut?.(dispose);api?.onPluginEnter?.(startTimer);
  $('#punch-in').onclick=action(async()=>{await save(saveRecord(store.state,{start:localStamp(now()),end:null,note:''}));});
  $('#punch-out').onclick=action(async()=>{await save(checkoutRecord(store.state,localStamp(now())));});
  $('#record-form').onsubmit=action(async event=>{event.preventDefault();await save(saveRecord(store.state,{id:editId,start:$('#record-start').value,end:$('#record-end').value,note:$('#record-note').value}));clearEdit();});
  $('#cancel-edit').onclick=clearEdit;
  $('#calculator').onsubmit=action(event=>{event.preventDefault();calculate();});
  $('#save-target').onclick=action(async()=>{const next=structuredClone(store.state);next.targetMinutes=Math.round(Number($('#target').value)*60);await save(parseState(next));calculate();});
  for(const id of ['period','anchor','from','to'])$('#'+id).onchange=action(()=>render());
  $('#reload').onclick=action(load);
  $('#export').onclick=action(async()=>{if(!store.state||store.busy)throw Error('请先载入数据并等待保存完成');const result=await call('fs.exporttext',exportRecords(store.state,$('#export-format').value,range()));status(result?.cancelled?'已取消导出':'打卡数据已导出');});
  $('#import-file').onchange=action(async()=>{const input=$('#import-file');const file=input.files?.[0];input.value='';if(!file)return;if(!store.state||store.busy)throw Error('请先载入数据');if(file.size>4*1024*1024)throw Error('导入文件不能超过 4 MB');const imported=readImport(await file.text());mergeRecords(store.state,imported);showConfirmation('导入打卡备份',`将合并 ${imported.records.length} 条记录。同 ID 以导入内容为准，保留现有每日目标。若时间重叠则不导入。`,async()=>{await save(mergeRecords(store.state,imported));});});
  $('#confirm-action').onclick=action(async()=>{if(!confirmAction)return;await confirmAction();confirmAction=undefined;$('#confirm-dialog').close();});
  $('#confirm-cancel').onclick=()=>{$('#confirm-dialog').close();confirmAction=undefined;};
  $('#calc-start').value=localStamp(now());$('#anchor').value=$('#from').value=$('#to').value=dayKey(now());clearEdit();writable();
  try{calculate();}catch(e){report(e);}
  if(api)api.onPluginReady(()=>{if(!initialized)void load().catch(report);});else status('网页预览 · 请从 MyTools 打开以保存记录');
  return {store,load,render,tick:renderLive,dispose};
}
if(typeof window!=='undefined'&&typeof document!=='undefined'){
  try{createClock(document,window.mytools);}catch(e){document.querySelector('#status').textContent='打卡初始化失败：'+e.message;}
}
