import fs from 'fs/promises';
import path from 'path';
import { eventId } from './eventContext.js';
import { S3Client, PutObjectCommand, DeleteObjectCommand, GetObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { HttpError } from './util.js';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

/**
 * Penyimpanan foto:
 *  - Cloudflare R2 (S3-compatible) bila R2_BUCKET diisi → wajib di Vercel
 *  - Folder lokal (UPLOAD_DIR) untuk development
 * Bucket R2 tetap PRIVAT; admin melihat foto lewat signed URL berumur pendek.
 */
const R2 = () => !!process.env.R2_BUCKET;
const PREFIX = 'r2:';
let s3;

function client() {
  if (!s3) {
    s3 = new S3Client({
      region: 'auto',
      forcePathStyle: true,
      requestChecksumCalculation:'WHEN_REQUIRED',
      responseChecksumValidation:'WHEN_REQUIRED',
      endpoint: process.env.R2_ENDPOINT || `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
      },
    });
  }
  return s3;
}

const uploadSecret=()=>{
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length<16) throw new Error('JWT_SECRET must be configured');
  return process.env.JWT_SECRET;
};
export const directUploadEnabled=()=>process.env.DIRECT_PHOTO_UPLOAD_ENABLED==='true' && R2();
export async function issuePhotoUpload({personId,sessionId,actor,bytes}) {
  if (!directUploadEnabled()) throw new HttpError(409,'Upload langsung belum diaktifkan.');
  if (!Number.isSafeInteger(bytes) || bytes<4000 || bytes>180000) throw new HttpError(400,'Ukuran foto harus 4–180 KB. Ambil ulang foto.');
  const key=`events/${eventId()}/direct/${personId}/${sessionId}/${randomUUID()}.jpg`;
  // Signed If-None-Match makes the browser grant create-only. Never grant GET,
  // DELETE or an overwrite URL for evidence already referenced by attendance.
  const url=await getSignedUrl(client(),new PutObjectCommand({Bucket:process.env.R2_BUCKET,Key:key,
    ContentType:'image/jpeg',ContentLength:bytes,IfNoneMatch:'*'}),{
    expiresIn:90,signableHeaders:new Set(['content-type','content-length','if-none-match']),
  });
  const upload_token=jwt.sign({kind:'photo_upload',event:eventId(),p:personId,s:sessionId,actor,key,bytes},uploadSecret(),{expiresIn:300,algorithm:'HS256'});
  return {url,upload_token,headers:{'Content-Type':'image/jpeg','If-None-Match':'*'},expires_in:90};
}
export function verifyPhotoUpload(token,{personId,sessionId,actor}) {
  if (!directUploadEnabled()) throw new HttpError(409,'Upload langsung belum diaktifkan.');
  let claims;
  try { claims=jwt.verify(String(token || ''),uploadSecret(),{algorithms:['HS256']}); }
  catch { throw new HttpError(410,'Izin upload foto berakhir. Ambil ulang foto.'); }
  if (claims.kind!=='photo_upload' || claims.event!==eventId() || claims.p!==personId || claims.s!==sessionId || claims.actor!==actor
    || !claims.key?.startsWith(`events/${eventId()}/direct/${personId}/${sessionId}/`)
    || !Number.isSafeInteger(claims.bytes) || claims.bytes<4000 || claims.bytes>180000) throw new HttpError(403,'Foto ini tidak berlaku untuk absensi Anda.');
  return claims;
}
export async function consumePhotoUpload(token,binding) {
  const claims=verifyPhotoUpload(token,binding);
  const input={Bucket:process.env.R2_BUCKET,Key:claims.key};
  const head=await client().send(new HeadObjectCommand(input),{abortSignal:AbortSignal.timeout(10000)});
  if (head.ContentLength!==claims.bytes || head.ContentType!=='image/jpeg') throw new HttpError(400,'Berkas foto tidak sesuai izin upload.');
  const image=await client().send(new GetObjectCommand({...input,Range:'bytes=0-2',IfMatch:head.ETag}),{abortSignal:AbortSignal.timeout(10000)});
  try {
    const bytes=await image.Body.transformToByteArray();
    if (bytes.length!==3 || bytes[0]!==0xff || bytes[1]!==0xd8 || bytes[2]!==0xff) throw new HttpError(400,'Foto harus berupa JPEG.');
  } finally { image.Body?.destroy?.(); }
  return PREFIX+claims.key;
}

/** @returns {Promise<string>} referensi yang disimpan di kolom photo_path */
export async function savePhoto(key, buf) {
  key = `events/${eventId()}/${key}`;
  if (R2()) {
    await client().send(new PutObjectCommand({
      Bucket: process.env.R2_BUCKET, Key: key, Body: buf, ContentType: 'image/jpeg',
    }));
    return PREFIX + key;
  }
  if (process.env.VERCEL) throw new Error('R2_BUCKET belum diatur — Vercel tidak punya disk permanen');
  const file = path.resolve(process.env.UPLOAD_DIR || './uploads', key);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, buf);
  return file;
}

export async function deletePhoto(ref) {
  if (!ref) return;
  if (ref.startsWith(PREFIX)) {
    await client().send(new DeleteObjectCommand({ Bucket: process.env.R2_BUCKET, Key: ref.slice(PREFIX.length) })).catch(() => {});
  } else {
    await fs.unlink(ref).catch(() => {});
  }
}

/** Signed URL R2 (dihitung lokal, tanpa request jaringan). null bila foto disimpan lokal. */
export async function photoUrl(ref, expiresIn = 3600) {
  if (!ref?.startsWith(PREFIX)) return null;
  return getSignedUrl(client(), new GetObjectCommand({
    Bucket: process.env.R2_BUCKET, Key: ref.slice(PREFIX.length),
  }), { expiresIn });
}

// Same-origin image bytes for PDF export; avoids requiring public R2 CORS.
export async function readPhoto(ref) {
  const maxBytes = 6 * 1024 * 1024;
  if (!ref.startsWith(PREFIX)) {
    if ((await fs.stat(ref)).size > maxBytes) throw new Error('Foto terlalu besar');
    return fs.readFile(ref);
  }
  const response = await client().send(new GetObjectCommand({ Bucket: process.env.R2_BUCKET, Key: ref.slice(PREFIX.length) }),
    { abortSignal: AbortSignal.timeout(20000) });
  const chunks = []; let length = 0;
  try {
    for await (const chunk of response.Body) {
      length += chunk.length;
      if (length > maxBytes) throw new Error('Foto terlalu besar');
      chunks.push(Buffer.from(chunk));
    }
  } finally { response.Body?.destroy?.(); }
  return Buffer.concat(chunks);
}
