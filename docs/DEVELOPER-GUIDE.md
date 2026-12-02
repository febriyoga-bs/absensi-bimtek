# Panduan developer skalabilitas

Gunakan Node.js >=20 dan branch fitur. Jangan menyalin `.env`, data peserta, fixture berkredensial, atau backup ke Git. Petunjuk konfigurasi dasar tetap di README aplikasi dan `server/.env.example`.

## Menjalankan pemeriksaan

```powershell
npm run install:all
npm test
npm run build
```

Tes memakai PostgreSQL sementara PGlite. Tambahan mencakup scope payload pribadi, proyeksi sekolah/penugasan dan RLS, receipt concurrent/replay/rollback, tanda tangan upload serta pemisahan tiket, cache lintas instance dengan transport simulasi, instrumentasi tanpa data pribadi, pembatalan request dan kompresi JPEG. Test tanda tangan tidak mengirim berkas ke R2; perilaku server storage harus diuji terpisah.

## Lokasi perubahan

| Area | Modul |
|---|---|
| Payload LO | `server/src/ownAssignmentSql.js` |
| Proyeksi daftar peserta | `server/src/rosterProjection.js` dan `server/migrations/001-roster-projection.sql` |
| Cache | `server/src/sharedCache.js`, `asyncCache.js`, `reporting.js` |
| Receipt | `server/src/attendanceReceipt.js` dan kedua router absensi |
| Foto | `server/src/storage.js`, `client/src/lib/photoUpload.js`, `jpegCompression.js` |
| Metrik | `server/src/performance.js`, `db.js`, `scopedConnection.js` |
| Beban | `load/scalability.js`, seed dan verifier di `server/scripts` |

## Aturan pengembangan

Gunakan `q` atau koneksi `pool` terlingkup event untuk query domain. `rawPool` hanya untuk metadata atau operasi administratif dengan kondisi event eksplisit. Jangan mengandalkan `search_path` persisten pada transaction pooler. Tabel baru harus memiliki RLS dan key event yang tepat; SQL adapter tidak otomatis memetakan nama domain baru.

Saat mengubah pencatatan, pertahankan unique attendance, pemeriksaan izin pada penulisan akhir, serta pengecualian berhalangan/ditolak. Jangan memindahkan upload, panggilan Redis atau analisis GPS ke dalam transaksi attendance. Retry payload yang sama menggunakan kunci sama; setelah mengganti foto atau isian gunakan kunci baru. Challenge yang kedaluwarsa perlu proses baru; receipt tidak memperpanjang masa hidup challenge.

Cache baru wajib menyebut lingkungan, event, parameter, dan semua cakupan hak akses jika menyimpan data personal. Cache saat ini hanya mencakup metadata roster dan ringkasan publik. `clear()` membersihkan cache lokal; invalidasi roster lintas instance bergantung pada revisi database, bukan penghapusan Redis yang dapat gagal.

## Status pemeriksaan sesi ini

12 tes penyatuan schema lulus sebelum perubahan optimasi. Tes baru dan build belum dieksekusi karena EPERM pada folder workspace dan kebijakan sesi menolak izin eksekusi tambahan. Jalankan semua perintah di atas sebelum review rilis. `git diff --check` hanya memeriksa whitespace; itu bukan parser, build, atau pengujian perilaku.
