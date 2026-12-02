import { readRevitHtml } from './revitHttp.js';
import { parseProgressPage,parseProgressSchoolPage,progressSourceUrl,progressSchoolUrl } from './pksProgressSource.js';
import { parseHtmlVerifierRanking,sourceMetric } from './revitProgressHtmlParser.js';
import { fetchCompleteSchoolPages } from './revitSchoolPages.js';
import { HttpError } from './util.js';

export const verifierRankingUrl='https://revitsd.kemendikdasmen.go.id/spab/dashboard-progress/kinerja?jenis=pks&bimtek=1&mode=sudah&by=verifikator&tab=progress';
export const loadHtmlProgressSummary=async(read=readRevitHtml)=>parseProgressPage(await read(progressSourceUrl));
export const loadHtmlVerifierRanking=async(read=readRevitHtml)=>parseHtmlVerifierRanking(await read(verifierRankingUrl),verifierRankingUrl);
export async function loadHtmlSchoolPage({hotel='',page=1,metric='total',perPage=20,query='',verifier=''}={},read=readRevitHtml){
  const url=new URL(progressSchoolUrl);
  url.search=new URLSearchParams({jenis:'pks',bimtek:'1',hotel,metric:sourceMetric(metric),mode:'sudah',q:query,page:String(page),per_page:String(perPage)});
  if(verifier){url.searchParams.set('verifikator',verifier);url.searchParams.set('tab','progress');}
  const body=await read(url.toString());
  if(!/<table\b/i.test(body))throw new HttpError(502,'Daftar sekolah HTML Revit tidak tersedia.');
  const result=parseProgressSchoolPage(body);
  return {...result,metric,hotel,page,pageSize:perPage,source:url.toString()};
}
export const loadHtmlProgressSchools=async()=>fetchCompleteSchoolPages((hotel,page,metric,perPage)=>loadHtmlSchoolPage({hotel,page,metric,perPage}));
