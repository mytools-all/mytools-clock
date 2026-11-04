import {parseState,statistics,minute} from './model.mjs';
const xml = value => String(value).replace(/[<>&"']/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c])).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'');
export function workbook(headers, rows) {
  return '<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?>' + '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="数据"><Table>' + [headers,...rows].map(row => '<Row>'+row.map(cell => '<Cell><Data ss:Type="'+(typeof cell==='number' && Number.isFinite(cell)?'Number':'String')+'">'+xml(cell)+'</Data></Cell>').join('')+'</Row>').join('') + '</Table></Worksheet></Workbook>';
}
export const md = value => String(value).replace(/&/g,'&amp;').replace(/\|/g,'\\|').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\r?\n/g,'<br>');
export function exportRecords(value,format,range) {
  const state=parseState(value);
  if (format==='json') return {name:'打卡-完整备份.json',content:JSON.stringify({kind:'mytools-clock',version:1,state},null,2)};
  const stats=statistics(state,range);
  const rows=state.records.filter(r=>minute(r.start)<range.end && (!r.end || minute(r.end)>range.start)).sort((a,b)=>a.start.localeCompare(b.start)).map(r=>[r.start.replace('T',' '),r.end?.replace('T',' ')||'未下班',r.end?minute(r.end)-minute(r.start):'',r.note]);
  const headers=['上班时间','下班时间','完整记录时长（分钟）','备注'];
  const daily=[['日期','范围内工时（分钟）'],...stats.days.map(d=>[d.date,d.minutes]),['合计',stats.totalMinutes]];
  if(format==='excel') return {name:'打卡-统计.xml',content:workbook(headers,[...rows,[],...daily])};
  if(format!=='md') throw Error('不支持的导出格式');
  const table=items=>items.map(row=>'| '+row.map(md).join(' | ')+' |').join('\n');
  return {name:'打卡-统计.md',content:'# 打卡统计\n\n范围内合计：'+stats.totalMinutes+' 分钟。未完成记录不计入工时。\n\n'+table([daily[0],['---','---'],...daily.slice(1)])+'\n\n## 相交记录（完整时长）\n\n'+table([headers,['---','---','---','---'],...rows])};
}
export function readImport(text) {
  if(new TextEncoder().encode(text).length>4*1024*1024) throw Error('导入文件不能超过 4 MB');
  const data=JSON.parse(text);
  if(data?.kind!=='mytools-clock' || data.version!==1 || !data.state) throw Error('请选择“打卡”导出的 JSON 备份');
  return parseState(data.state);
}
export function mergeRecords(current,incoming) {
  const next=parseState(current), imported=parseState(incoming);
  const records=new Map(next.records.map(r=>[r.id,r]));imported.records.forEach(r=>records.set(r.id,r));
  next.records=[...records.values()]; return parseState(next);
}
