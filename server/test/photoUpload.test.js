import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { eventContext } from '../src/eventContext.js';
import { verifyChallenge } from '../src/auth.js';
import { verifyPhotoUpload } from '../src/storage.js';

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
