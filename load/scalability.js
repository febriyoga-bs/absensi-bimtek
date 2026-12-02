import http from 'k6/http';
import { check,sleep,fail } from 'k6';
import exec from 'k6/execution';
import encoding from 'k6/encoding';
import { SharedArray } from 'k6/data';
import { Counter,Trend } from 'k6/metrics';

const base=String(__ENV.STAGING_BASE_URL || '').replace(/\/$/,'');
// Exact host allowlist and an explicit acknowledgement; redirects are disabled.
const host=(/^https?:\/\/([^/]+)/.exec(base) || [])[1];
if (__ENV.SCALABILITY_STAGING!=='I_CONFIRM_NON_PRODUCTION' || !host || host!==__ENV.STAGING_ALLOWED_HOST || /[?#@]/.test(base)) throw new Error('Confirm staging and set an exact STAGING_ALLOWED_HOST (including port).');
const fixtures=new SharedArray('synthetic-fixtures',()=>[JSON.parse(open(__ENV.FIXTURE_FILE))])[0];
if (fixtures.event<1000) throw new Error('Only synthetic fixture events >=1000 are accepted.');
const seconds=Number(__ENV.WINDOW_SECONDS || 300),target=Number(__ENV.PARTICIPANTS || fixtures.people.length),mode=__ENV.MODE || 'both';
if (![60,300].includes(seconds) || !['lo','self','both'].includes(mode) || target<1 || target>fixtures.people.length) throw new Error('Invalid test scenario');
const image=open(__ENV.PHOTO_FILE,'b'),photo=`data:image/jpeg;base64,${encoding.b64encode(image)}`;
const completed=new Counter('checkins_completed'),replays=new Counter('replays_verified'),journey=new Trend('checkin_journey_ms',true);
const scenarios={};
if(mode!=='self')scenarios.lo={executor:'constant-vus',vus:100,duration:`${seconds}s`,exec:'loRead'};
if(mode!=='lo')scenarios.self={executor:'constant-arrival-rate',rate:target,timeUnit:`${seconds}s`,duration:`${seconds}s`,preAllocatedVUs:100,maxVUs:500,gracefulStop:'30s',exec:'selfCheckin'};
export const options={scenarios,maxRedirects:0,thresholds:{checks:['rate==1'],http_req_failed:['rate==0'],
  http_req_duration:['p(95)<2000','p(99)<5000'],dropped_iterations:['count==0'],
  ...(mode==='lo'?{}:{checkins_completed:[`count==${target}`],replays_verified:[`count==${target}`],checkin_journey_ms:['p(95)<10000']})},
  summaryTrendStats:['min','med','p(95)','p(99)','max']};
const url=path=>`${base}/api${path}${path.includes('?')?'&':'?'}event=${fixtures.event}`;
export function setup(){
  const response=http.get(`${base}/api/scalability`,{tags:{name:'staging-safety-check'}});
  if(response.status!==200 || response.json('kind')!=='scalability-staging')throw new Error('Target did not identify itself as a staging load-test server');
  // Target is 100 already-active LO, so warm login sequentially before the burst.
  return {logins:mode==='self'?[]:fixtures.owners.map(owner=>requireOK(post('/admin/login',owner),'LO warm login'))};
}
function post(path,body,headers={}){return http.post(url(path),JSON.stringify(body),{headers:{'Content-Type':'application/json',...headers},tags:{name:path}});}
function requireOK(response,label){if(!check(response,{[label]:r=>r.status===200}))fail(label);return response.json();}
export function loRead(data){
  const login=data.logins[(__VU-1)%data.logins.length];
  const headers={Authorization:`Bearer ${login.token}`};
  const path='/admin/scan/participants?category=sekolah&lo_id=mine';
  requireOK(http.get(url(path),{headers,tags:{name:'/admin/scan/participants'}}),'LO directory');
  sleep(5);
}
export function selfCheckin(){
  const index=exec.scenario.iterationInTest;
  if(index>=target)fail('Fixture exhausted');
  const person=fixtures.people[index],started=Date.now();
  const challenge=requireOK(post('/challenge',{code:person.code,role:person.role}),'Challenge');
  requireOK(post('/precheck',{token:challenge.token,lat:person.lat,lng:person.lng,accuracy:5}),'Location precheck');
  const samples=Array.from({length:5},(_,i)=>({lat:person.lat+i*0.000001,lng:person.lng+i*0.000001,accuracy:5,
    altitude:5,altitudeAccuracy:1,ts:Date.now()-4000+i*1000,at:Date.now()-4000+i*1000}));
  const body={token:challenge.token,samples,deviceId:`synthetic-${fixtures.event}-${index}`,clientTime:new Date().toISOString(),meta:{webdriver:true}};
  if(__ENV.DIRECT_UPLOAD==='true'){
    const ticket=requireOK(post('/photo-upload',{token:challenge.token,bytes:image.byteLength}),'Upload grant');
    const upload=http.put(ticket.url,image,{headers:ticket.headers,tags:{name:'private-photo-upload'}});
    if(!check(upload,{'Direct upload':r=>r.status>=200 && r.status<300}))fail('Photo upload');
    body.upload_token=ticket.upload_token;
  }else body.photo=photo;
  const headers={'Idempotency-Key':`load-${fixtures.event}-${index}-request`};
  const receipt=requireOK(post('/attendance',body,headers),'Attendance');
  if(!check(receipt,{'Attendance accepted':r=>['valid','review'].includes(r.status)}))fail('Attendance status');
  completed.add(1);journey.add(Date.now()-started);
  const replay=requireOK(post('/attendance',body,headers),'Same request replay');
  if(check(replay,{'Replay matches original':r=>r.at===receipt.at && r.name===receipt.name && r.status===receipt.status}))replays.add(1);
}
