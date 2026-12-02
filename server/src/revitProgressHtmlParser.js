import { progressLabels, progressStage } from '../../shared/pksProgress.js';
import { HttpError } from './util.js';

export const htmlProgressLabels=[...progressLabels.slice(0,6),['rab_verifikasi','RAB disetujui verifikator'],
  ...progressLabels.slice(6,9),['sk_ppk','Masuk SK PPK'],...progressLabels.slice(9)];
export const htmlProgressGroups=[
  {label:'Biodata',className:'pks-progress-group--bio',metrics:['login','bio_isi','bio_kirim','bio_ok']},
  {label:'Proposal',className:'pks-progress-group--rab',metrics:['rab_kirim','rab_verifikasi']},
  {label:'RAB & BA',className:'pks-progress-group--rab',metrics:['sepakat_rab','ba']},
  {label:'PKS',className:'pks-progress-group--pks',metrics:['pks','sk_ppk','pks_ppk','meterai']},
];
export const htmlText=value=>String(value || '').replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/&nbsp;|&#160;/g,' ')
  .replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&ndash;|&#8211;/g,'–').replace(/&mdash;|&#8212;/g,'—').replace(/\s+/g,' ').trim();
export const attribute=(html,name)=>html.match(new RegExp(`\\b${name}=["']([^"']*)["']`,'i'))?.[1];
const cells=row=>[...row.matchAll(/<t[dh]\b([^>]*)>([\s\S]*?)<\/t[dh]>/gi)].map(([,attrs,body])=>({attrs,body,text:htmlText(body)}));
const rows=html=>[...html.matchAll(/<tr\b([^>]*)>([\s\S]*?)<\/tr>/gi)].map(([,attrs,body])=>({attrs,cells:cells(body)}));
export function htmlMetric(label){
  const text=htmlText(label).toLowerCase();
  if (/^(total sekolah|sekolah)$/.test(text))return 'total';
  if (/rab disetujui verifikator/.test(text))return 'rab_verifikasi';
  if (/masuk sk ppk/.test(text))return 'sk_ppk';
  return progressStage(text);
}
export const sourceMetric=metric=>({rab_kirim:'kirim_rab',rab_verifikasi:'verval',sk_ppk:'sk'}[metric] || metric);
function integer(cell){
  const value=attribute(cell.attrs,'data-value') ?? htmlText(cell.body.replace(/<small\b[^>]*>[\s\S]*?<\/small>/gi,''));
  if(!/^\d[\d.]*$/.test(value))throw new HttpError(502,'Angka progres HTML Revit tidak valid.');
  return Number(value.replace(/\./g,''));
}
function metadata(keys){
  return {metricLabels:htmlProgressLabels.filter(([key])=>keys.includes(key)),
    groups:htmlProgressGroups.map(group=>({...group,metrics:group.metrics.filter(key=>keys.includes(key))})).filter(group=>group.metrics.length)};
}
export function parseHtmlProgressSummary(html,source){
  const tables=[...html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)].map(([,body])=>body);
  const table=tables.find(body=>/<thead\b/i.test(body) && /<th\b[^>]*[^>]*>\s*Hotel\s*<\/th>/i.test(body));
  if(!table)return null;
  const head=rows(table.match(/<thead\b[^>]*>([\s\S]*?)<\/thead>/i)?.[1] || '');
  const stages=head.at(-1)?.cells.map(cell=>htmlMetric(cell.text)) || [];
  if(!stages.length || stages.some(key=>!key) || new Set(stages).size!==stages.length)throw new HttpError(502,'Kolom ringkasan Revit berubah.');
  const keys=['total',...stages,'tidak_terdata'];
  const hotels=rows(table.match(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/i)?.[1] || '').map(row=>{
    if(row.cells.length!==keys.length+1)throw new HttpError(502,'Jumlah kolom venue Revit tidak cocok.');
    return {hotel:row.cells[0].text,metrics:Object.fromEntries(keys.map((key,index)=>[key,integer(row.cells[index+1])]))};
  });
  if(!hotels.length || hotels.some(row=>!row.hotel))throw new HttpError(502,'Ringkasan venue Revit kosong.');
  const totals=Object.fromEntries(keys.map(key=>[key,hotels.reduce((sum,row)=>sum+row.metrics[key],0)]));
  const labelMap=new Map(htmlProgressLabels),denominator=totals.total-totals.tidak_terdata;
  for(const hotel of hotels)if(hotel.metrics.tidak_terdata>hotel.metrics.total || stages.some(key=>hotel.metrics[key]>hotel.metrics.total-hotel.metrics.tidak_terdata))throw new HttpError(502,'Total progres venue Revit tidak konsisten.');
  return {source,updatedAt:htmlText(html.match(/diperbarui\s*([^<]+)/i)?.[1]),...metadata(keys),
    hotels,metrics:keys.map(metric=>({metric,sourceMetric:sourceMetric(metric),label:labelMap.get(metric),value:totals[metric],
      percent:`${(metric==='total'?100:(metric==='tidak_terdata'?totals.total:denominator)?totals[metric]*100/(metric==='tidak_terdata'?totals.total:denominator):0).toFixed(1).replace('.',',')}%`}))};
}
export function parseHtmlVerifierRanking(html,source){
  const head=rows(html.match(/<thead\b[^>]*>([\s\S]*?)<\/thead>/i)?.[1] || '')[0]?.cells;
  if(!head)throw new HttpError(502,'Header peringkat verifikator Revit tidak tersedia.');
  const keys=head.map(cell=>htmlMetric(cell.text.replace(/[↕↑↓]/g,'').trim()));
  const stages=keys.filter(key=>key && !['total','tidak_terdata'].includes(key));
  const nameColumn=head.findIndex(cell=>/^verifikator\b/i.test(cell.text)),coordinatorColumn=head.findIndex(cell=>/^koordinator\b/i.test(cell.text));
  if(nameColumn<0 || !keys.includes('total') || stages.length<10 || new Set(stages).size!==stages.length)throw new HttpError(502,'Kolom peringkat verifikator Revit berubah.');
  const seen=new Set();
  const owners=rows(html).filter(row=>/\bdata-performance-main(?:\s|=|$)/i.test(row.attrs)).map(row=>{
    if(row.cells.length!==head.length)throw new HttpError(502,'Baris peringkat verifikator tidak lengkap.');
    const name=row.cells[nameColumn].text,id=attribute(row.cells[nameColumn].body,'data-verifikator');
    if(!id || !/^\d+$/.test(id) || seen.has(id) || !name)throw new HttpError(502,'Identitas verifikator sumber tidak valid atau berulang.');
    seen.add(id);
    const metrics=Object.fromEntries(keys.map((key,index)=>key?[key,integer(row.cells[index])]:null).filter(Boolean));
    const total=metrics.total,denominator=total-(metrics.tidak_terdata || 0);
    if(denominator<0 || stages.some(key=>metrics[key]>denominator))throw new HttpError(502,'Angka peringkat verifikator tidak konsisten.');
    const overall=denominator?stages.reduce((sum,key)=>sum+metrics[key],0)*100/(denominator*stages.length):null;
    return {source_id:id,name,coordinator:row.cells[coordinatorColumn]?.text || '',total,metrics,overall,venue:'',venues:[],los:[]};
  });
  if(!owners.length)throw new HttpError(502,'Tabel peringkat verifikator Revit kosong.');
  const footer=rows(html.match(/<tfoot\b[^>]*>([\s\S]*?)<\/tfoot>/i)?.[1] || '')[0];
  if(footer && integer(footer.cells[1])!==owners.reduce((sum,row)=>sum+row.total,0))throw new HttpError(502,'Total peringkat verifikator Revit tidak cocok.');
  owners.sort((a,b)=>(b.overall ?? -1)-(a.overall ?? -1) || a.name.localeCompare(b.name,'id'));
  let rank=0;owners.forEach((row,index)=>{if(index===0 || row.overall!==owners[index-1].overall)rank=index+1;row.rank=row.overall==null?null:rank;});
  return {source,kind:'verifier-html',updatedAt:null,owners,...metadata(keys.filter(Boolean)),stageCount:stages.length};
}
