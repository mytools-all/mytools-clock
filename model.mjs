export const pad = n => String(n).padStart(2,'0');
export const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
export const localStamp = d => `${dayKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
export function minute(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw Error('请输入有效日期和时间');
  const date = new Date(value+'Z');
  if (!Number.isFinite(+date) || date.toISOString().slice(0,16)!==value || value<'1901' || value>'2099-12-31T23:59') throw Error('日期和时间无效（1901—2099 年）');
  return +date/60000;
}
export const stamp = n => new Date(n*60000).toISOString().slice(0,16);
export function initialState() { return {version:1,targetMinutes:480,viewMode:'simple',ruleMode:'duration',fixedTime:'18:00',records:[]}; }
export function parseState(value) {
  if (value===null) return initialState();
  if (!value || value.version!==1 || !Number.isInteger(value.targetMinutes) || value.targetMinutes<1 || value.targetMinutes>1440 || !Array.isArray(value.records) || value.records.length>10000) throw Error('打卡数据无效或版本不支持，已停止写入');
  const viewMode=value.viewMode ?? 'complex',ruleMode=value.ruleMode ?? 'duration',fixedTime=value.fixedTime ?? '18:00';
  if (!['simple','complex'].includes(viewMode) || !['duration','fixed'].includes(ruleMode) || typeof fixedTime!=='string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(fixedTime)) throw Error('打卡设置无效');
  const result = structuredClone(value); const ids = new Set(); let end = -Infinity;
  const sorted = [...result.records].sort((a,b)=>String(a?.start).localeCompare(String(b?.start)));
  for (const record of sorted) {
    if (!record || typeof record.id!=='string' || !record.id || record.id.length>128 || ids.has(record.id) || typeof record.note!=='string' || record.note.length>300) throw Error('打卡记录无效');
    const start = minute(record.start), finish = record.end===null ? Infinity : minute(record.end);
    if (finish<=start || start<end) throw Error('打卡时间重叠、顺序错误或存在多条未完成记录');
    ids.add(record.id); end=finish;
  }
  return {version:1,targetMinutes:result.targetMinutes,viewMode,ruleMode,fixedTime,records:result.records.map(({id,start,end,note})=>({id,start,end,note}))};
}
export function saveRecord(state, record) {
  const next = structuredClone(state);
  const item = {id:record.id || crypto.randomUUID(),start:record.start,end:record.end || null,note:record.note.trim()};
  const index=next.records.findIndex(r=>r.id===item.id);
  if (index<0) next.records.push(item); else next.records[index]=item;
  return parseState(next);
}
export function period(kind, anchor, from, to) {
  const base = minute(anchor+'T00:00'); const d=new Date(base*60000); let start=base,end=base+1440;
  if (kind==='week') { start-=((d.getUTCDay()+6)%7)*1440; end=start+7*1440; }
  else if (['month','quarter','year'].includes(kind)) {
    const y=d.getUTCFullYear(), m=kind==='year'?0:kind==='quarter'?Math.floor(d.getUTCMonth()/3)*3:d.getUTCMonth();
    start=Date.UTC(y,m,1)/60000;end=Date.UTC(y,m+(kind==='year'?12:kind==='quarter'?3:1),1)/60000;
  } else if (kind==='custom') { start=minute(from+'T00:00');end=minute(to+'T00:00')+1440; if(end<=start) throw Error('结束日期不能早于开始日期'); }
  else if (kind!=='day') throw Error('统计范围无效');
  return {start,end};
}
export function statistics(value, range) {
  const state=parseState(value);const days=new Map();let count=0;
  for (const record of state.records) {
    if (!record.end) continue;
    let start=Math.max(minute(record.start),range.start); const end=Math.min(minute(record.end),range.end);
    if(start>=end) continue;
    count++;
    while(start<end) { const boundary=Math.min((Math.floor(start/1440)+1)*1440,end);const key=stamp(start).slice(0,10);days.set(key,(days.get(key)||0)+boundary-start);start=boundary; }
  }
  const rows=[...days].sort(([a],[b])=>a.localeCompare(b)).map(([date,minutes])=>({date,minutes}));
  return {days:rows,totalMinutes:rows.reduce((n,r)=>n+r.minutes,0),pairs:count,pending:state.records.filter(r=>!r.end && minute(r.start)<range.end).length};
}
export function earliest(start,targetMinutes,completed=0,breakMinutes=0) {
  if (![targetMinutes,completed,breakMinutes].every(Number.isFinite) || targetMinutes<=0 || targetMinutes>1440 || completed<0 || breakMinutes<0 || breakMinutes>1440) throw Error('工时或休息时长无效');
  const result=stamp(minute(start)+Math.max(0,Math.round(targetMinutes-completed))+Math.round(breakMinutes));
  minute(result); return result;
}
export const duration = minutes => `${Math.floor(minutes/60)} 小时 ${minutes%60} 分钟`;

export function checkoutStatus(value, nowValue) {
  const state=parseState(value),now=minute(nowValue),open=state.records.find(r=>r.end===null);
  const day=period('day',nowValue.slice(0,10));
  const completedToday=statistics(state,day).totalMinutes;
  const currentToday=open?Math.max(0,now-Math.max(minute(open.start),day.start)):0;
  if (!open) return {open:null,todayMinutes:completedToday,allowed:false,remaining:0,threshold:null};
  const start=minute(open.start);
  let threshold;
  if(state.ruleMode==='fixed') {
    threshold=minute(open.start.slice(0,10)+'T'+state.fixedTime);
  } else {
    const completed=statistics(state,period('day',open.start.slice(0,10))).totalMinutes;
    threshold=start+Math.max(0,state.targetMinutes-completed);
  }
  threshold=Math.max(start+1,threshold);
  return {open,todayMinutes:completedToday+currentToday,allowed:now>=threshold,remaining:Math.max(0,threshold-now),threshold:stamp(threshold)};
}
export function checkoutRecord(state, nowValue) {
  const status=checkoutStatus(state,nowValue);
  if(!status.open) throw Error('请先上班打卡');
  if(!status.allowed) throw Error(`尚未达到下班条件，最早 ${status.threshold.replace('T',' ')} 可打卡`);
  return saveRecord(state,{...status.open,end:nowValue});
}
