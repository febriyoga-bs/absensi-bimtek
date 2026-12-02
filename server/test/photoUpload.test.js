import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { eventContext } from '../src/eventContext.js';
import { verifyChallenge } from '../src/auth.js';
import { verifyPhotoUpload,issuePhotoUpload } from '../src/storage.js';

test('upload grants cannot become attendance challenges or cross event/person/session/actor boundaries',()=>{
  const names=['DIRECT_PHOTO_UPLOAD_ENABLED','R2_BUCKET','JWT_SECRET'];
  const old=Object.fromEntries(names.map(name=>[name,process.env[name]]));
  try {
    process.env.DIRECT_PHOTO_UPLOAD_ENABLED='true';process.env.R2_BUCKET='synthetic-test-bucket';process.env.JWT_SECRET='synthetic-upload-secret-only';
    eventContext.run({id:4},()=>{
      const claims={kind:'photo_upload',event:4,p:1,s:2,actor:'LO 1',key:'events/4/direct/1/2/test.jpg',bytes:5000};
      const sign=changes=>jwt.sign({...claims,...changes},process.env.JWT_SECRET,{expiresIn:60});
      const binding={personId:1,sessionId:2,actor:'LO 1'};
      assert.equal(verifyPhotoUpload(sign({}),binding).p,1);
      assert.equal(verifyChallenge(sign({})),null);
      for (const changes of [{event:5},{p:2},{s:3},{actor:'LO 2'},{kind:'attendance_challenge'},{key:'events/5/direct/1/2/test.jpg'},{bytes:200000}]) {
        assert.throws(()=>verifyPhotoUpload(sign(changes),binding),error=>error.status===403);
      }
    });
  } finally { for (const name of names) if(old[name]===undefined)delete process.env[name];else process.env[name]=old[name]; }
});

test('presigned upload requires create-only header, exact length and JPEG content type without storage requests',async()=>{
  const config={DIRECT_PHOTO_UPLOAD_ENABLED:'true',R2_BUCKET:'synthetic-test-bucket',JWT_SECRET:'synthetic-signing-secret-only',
    R2_ENDPOINT:'https://fixture.invalid',R2_ACCESS_KEY_ID:'synthetic-key',R2_SECRET_ACCESS_KEY:'synthetic-secret'};
  const old=Object.fromEntries(Object.keys(config).map(name=>[name,process.env[name]]));
  Object.assign(process.env,config);
  try {
    await eventContext.run({id:4},async()=>{
      const ticket=await issuePhotoUpload({personId:1,sessionId:2,actor:'LO 1',bytes:5000});
      const url=new URL(ticket.url),headers=url.searchParams.get('X-Amz-SignedHeaders').split(';');
      for(const header of ['content-type','content-length','if-none-match'])assert.ok(headers.includes(header));
      assert.equal(ticket.headers['If-None-Match'],'*');
      assert.equal(url.searchParams.get('X-Amz-Expires'),'90');
      assert.ok(![...url.searchParams.keys()].some(name=>/checksum/i.test(name)));
    });
  } finally {for(const name of Object.keys(config))if(old[name]===undefined)delete process.env[name];else process.env[name]=old[name];}
});
