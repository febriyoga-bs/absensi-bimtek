import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compressedJpeg } from './jpegCompression.js';

test('photo encoding reduces quality only as required and stops at a bounded quality',()=>{
  const calls=[];
  const image=compressedJpeg({toDataURL:(_type,quality)=>{calls.push(quality);return 'data:image/jpeg;base64,'+'A'.repeat(quality>0.55?220000:120000);}});
  assert.deepEqual(calls,[0.75,0.65,0.55]);
  assert.equal(image.length,'data:image/jpeg;base64,'.length+120000);
});
