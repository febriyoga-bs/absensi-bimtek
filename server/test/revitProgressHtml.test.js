import {test} from 'node:test';
import assert from 'node:assert/strict';
import {htmlProgressLabels,parseHtmlVerifierRanking} from '../src/revitProgressHtmlParser.js';
import {parseProgressPage,parseProgressSchoolPage} from '../src/pksProgressSource.js';
import {loadHtmlProgressSummary,loadHtmlVerifierRanking,loadHtmlSchoolPage,verifierRankingUrl} from '../src/revitProgressHtml.js';

const stages=htmlProgressLabels.slice(1,-1);
const summary=`<p>diperbarui 02/12/2026 13:45</p><table><thead><tr><th rowspan="2">Hotel</th><th rowspan="2">Total sekolah</th><th colspan="12">Tahap</th><th rowspan="2">Tidak terdata</th></tr>
  <tr>${stages.map(([,label],i)=>`<th>${i+1}. ${label}</th>`).join('')}</tr></thead><tbody>
  ${['A','B'].map(hotel=>`<tr><td>${hotel}</td><td><button>10</button><small>100%</small></td>${stages.map(()=>'<td><button>5</button><small>50%</small></td>').join('')}<td><span>0</span></td></tr>`).join('')}</tbody></table>`;
const rankingRow=(id,name,value)=>`<tr data-performance-main=""><td data-performance-no=""></td><td data-value="${name}"><button data-verifikator="${id}" data-owner="${name}" data-metric="total">${name}</button></td><td data-value="Coordinator">Coordinator</td><td data-value="10">10</td>${stages.map(()=>`<td data-value="${value}"><span>${value}</span><small>${value*10}%</small></td>`).join('')}<td data-value="0">0<small>0%</small></td></tr>`;
const ranking=(body)=>`<table><thead><tr><th>No</th><th>Verifikator ↕</th><th>Koordinator</th><th>Sekolah</th>${stages.map(([,label])=>`<th>${label}</th>`).join('')}<th>Tidak terdata</th></tr></thead><tbody>${body}</tbody></table>`;

test('HTML summary reads plain button counts, percentages separately and both new columns',()=>{
  const result=parseProgressPage(summary);
  assert.equal(result.metrics.find(row=>row.metric==='total').value,20);
  assert.equal(result.metrics.find(row=>row.metric==='bio_isi').value,10);
  assert.equal(result.metrics.find(row=>row.metric==='rab_verifikasi').value,10);
  assert.equal(result.metrics.find(row=>row.metric==='sk_ppk').value,10);
  assert.equal(result.hotels[0].metrics.login,5);
  assert.equal(result.groups.flatMap(group=>group.metrics).length,12);
});

test('verifier source IDs, ties and independent zero milestones do not shift columns',()=>{
  const result=parseHtmlVerifierRanking(ranking(rankingRow('1','Alpha',5)+rankingRow('2','Beta',5)+rankingRow('3','Gamma',0)),verifierRankingUrl);
  assert.deepEqual(result.owners.map(row=>[row.source_id,row.overall,row.rank]),[['1',50,1],['2',50,1],['3',0,3]]);
  assert.equal(result.stageCount,12);
  assert.equal(result.owners[0].metrics.sk_ppk,5);
  assert.throws(()=>parseHtmlVerifierRanking(ranking(rankingRow('1','Alpha',5)+rankingRow('1','Beta',5)),verifierRankingUrl),/berulang/);
  assert.throws(()=>parseHtmlVerifierRanking('<html>Masuk ke SPAB</html>',verifierRankingUrl),/Header/);
});

test('summary and ranking readers only use their independent HTML pages, never export',async()=>{
  const calls=[];
  const read=async url=>{calls.push(url);return url.includes('/kinerja?')?ranking(rankingRow('1','Alpha',5)):summary;};
  await loadHtmlProgressSummary(read);await loadHtmlVerifierRanking(read);
  assert.deepEqual(calls,['https://revitsd.kemendikdasmen.go.id/spab/dashboard-progress',verifierRankingUrl]);
  assert.ok(calls.every(url=>!url.includes('/export')));
});

test('a failed summary does not prevent reading verifier ranking',async()=>{
  const read=async url=>{
    if(!url.includes('/kinerja?'))throw new Error('Summary unavailable');
    return ranking(rankingRow('1','Alpha',5));
  };
  await assert.rejects(loadHtmlProgressSummary(read),/Summary unavailable/);
  assert.equal((await loadHtmlVerifierRanking(read)).owners[0].name,'Alpha');
});

test('school detail forwards verifier, stage, search and page to HTML source',async()=>{
  let requested;
  const result=await loadHtmlSchoolPage({metric:'rab_verifikasi',verifier:'2713',page:2,query:'SD A'},async url=>{
    requested=new URL(url);return '<table></table><p>21–40 dari 50 sekolah</p>';
  });
  assert.equal(requested.searchParams.get('metric'),'verval');
  assert.equal(requested.searchParams.get('verifikator'),'2713');
  assert.equal(requested.searchParams.get('page'),'2');
  assert.equal(requested.searchParams.get('q'),'SD A');
  assert.equal(result.total,50);
});

test('multi-program school achievements use the least biodata progress and explicit later stages',()=>{
  const result=parseProgressSchoolPage(`<table><tr><td>School NPSN 12345678</td><td>District</td><td>Hotel</td><td>Verifier</td><td>Coordinator</td><td>
    <div><span>Sudah verifikasi biodata</span><span>Kirim proposal RAB</span><span>TTE Kepsek PKS</span></div>
    <div><span>Sudah mengisi biodata</span><span>Kirim proposal RAB</span></div>
    </td></tr></table><p>1–1 dari 1 sekolah</p>`);
  assert.deepEqual(result.rows[0].achieved,['login','bio_isi','rab_kirim']);
  assert.equal(result.rows[0].achieved.includes('pks'),false);
});
