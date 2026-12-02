import { api } from '../api.js';

export async function prepareAttendancePhoto(body,path,admin=false) {
  if (import.meta.env?.VITE_DIRECT_PHOTO_UPLOAD!=='true' || !body.photo) return body;
  const match=/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(body.photo);
  if (!match) throw new Error('Foto kamera tidak valid. Ambil ulang foto.');
  const binary=atob(match[1]), bytes=Uint8Array.from(binary,char=>char.charCodeAt(0));
  const ticket=await api(path,{method:'POST',admin,body:{code:body.code,session_id:body.session_id,token:body.token,bytes:bytes.length}});
  if (new URL(ticket.url).protocol!=='https:') throw new Error('Alamat upload tidak valid.');
  const response=await fetch(ticket.url,{method:'PUT',body:new Blob([bytes],{type:'image/jpeg'}),
    headers:ticket.headers,credentials:'omit',redirect:'error',signal:AbortSignal.timeout(30000)});
  if (!response.ok && response.status!==412) throw new Error('Upload foto gagal. Periksa koneksi dan coba lagi.');
  const {photo,...metadata}=body;
  return {...metadata,upload_token:ticket.upload_token};
}
