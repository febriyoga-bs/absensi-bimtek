# Panduan uji beban staging

Pengujian menggunakan data sintetis pada event baru, bukan kegiatan produksi. Belum ada hasil k6 dalam pekerjaan ini. Diperlukan host staging, PostgreSQL staging unified, flag yang sesuai dan k6 terpasang. Untuk perbandingan baseline, gunakan salinan `bimtek_4` sebelum membuat fixture sintetis dan laporkan kedua dataset secara terpisah.

## Persiapan

1. Jalankan tes unit/integrasi serta build menurut Developer Guide.
2. Siapkan salinan staging, terapkan migrasi dan aktifkan receipt. Aktifkan jalur relasional/cache sesuai skenario yang dibandingkan.
3. Set `SCALABILITY_STAGING=I_CONFIRM_NON_PRODUCTION`, `STAGING_DATABASE_URL` untuk script, serta `DATABASE_URL` pada server staging. Kedua URL harus benar-benar mengarah ke staging. Marker hanya pernyataan operator; script tidak dapat mengenali billing project produksi secara otomatis.
4. Aktifkan `PUBLIC_SELF_CHECK_IN_ENABLED=true` pada server staging. Untuk UI manusia, build dengan `VITE_PUBLIC_SELF_CHECK_IN=true`.
5. Sesuaikan rate limit NAT pada staging menurut Deployment Guide. Gunakan JWT dan bucket staging terpisah.

## Membuat fixture

```powershell
$env:FIXTURE_EVENT_ID='4004'
$env:FIXTURE_PEOPLE='5000'
node server/scripts/seed-scalability.js
```

Script menolak event yang sudah ada. Ia membuat satu event draft baru, satu venue sintetis, sesi resmi untuk dua jam, 100 akun LO, peserta, sekolah dan roster. Tidak ada schema fisik baru atau penghapusan kegiatan lain. Output `server/data/scalability-4004.local.json` berisi password sintetis dan diabaikan Git. Jaga file tetap privat. Gunakan event ID baru untuk setiap pengulangan uji tulis agar challenge tidak ditolak sebagai sudah absen. Untuk smoke test buat event terpisah dengan 10 peserta, lalu 100, 1.000 dan 5.000; jangan langsung mulai dari target tertinggi.

## Menjalankan k6

Dari direktori `load`, dengan variabel lingkungan yang sudah diisi:

```powershell
$env:SCALABILITY_STAGING='I_CONFIRM_NON_PRODUCTION'
$env:STAGING_BASE_URL='https://preview-staging.example.invalid'
$env:STAGING_ALLOWED_HOST='preview-staging.example.invalid'
$env:FIXTURE_FILE='../server/data/scalability-4004.local.json'
$env:PHOTO_FILE='./fixtures/camera.jpg'
$env:MODE='both'
$env:WINDOW_SECONDS='300'
k6 run --summary-export results-4004.local.json scalability.js
```

Ganti alamat contoh dengan preview staging yang nyata. `STAGING_ALLOWED_HOST` harus sama persis, termasuk port jika ada. Setup memeriksa `/api/scalability`, yang hanya tersedia bila server mengaktifkan marker staging. Redirect HTTP dinonaktifkan. Foto contoh merupakan gambar sintetis 15.498 byte tanpa wajah atau data pribadi; foto ini bukan pengukuran kualitas kamera atau ukuran foto pengguna.

`MODE=lo` menguji 100 akun yang login lebih dahulu lalu membaca halaman peserta setiap 5 detik. `MODE=self` menguji peserta saja; `both` menjalankan keduanya. `WINDOW_SECONDS` hanya menerima 60 atau 300. Untuk direct upload set `DIRECT_UPLOAD=true`, aktifkan backend direct upload, dan gunakan bucket staging. Script tidak menguji dialog izin kamera browser; kiriman webdriver sengaja dapat berstatus review.

Setiap peserta mengirim challenge, precheck, attendance dan replay; direct upload menambah grant dan PUT storage. Untuk 5.000 peserta dalam satu menit, itu sekitar 333 request API/detik tanpa direct upload atau 417 request API/detik ditambah 83 PUT storage/detik dengan direct upload, sebelum request LO dan retry lain. Ini perhitungan, bukan hasil pengukuran.

## Rekonsiliasi dan pelaporan

```powershell
node server/scripts/verify-scalability.js server/data/scalability-4004.local.json
```

Perintah verifier dijalankan dari root repo. Ia memeriksa seluruh peserta fixture untuk sesi tersebut: jumlah catatan, status valid/review, jumlah foto dan orang unik harus sama dengan jumlah peserta. Referensi foto bukan bukti bahwa seluruh byte storage dapat dibaca; periksa objek privat dan sampel foto secara terpisah. Jika menguji sebagian fixture, buat fixture baru dengan ukuran yang sesuai agar verifier tetap memeriksa jumlah yang benar.

Simpan p50/p95/p99, completed, replay, dropped_iterations, error rate, waktu akhir penyelesaian, pool wait, CPU, lock wait, egress database, operasi storage dan ukuran foto. Hasil k6 harus dilengkapi hasil verifier. Kegagalan harus diselidiki sebelum menambah beban. Satu pengujian sintetis yang lulus belum membuktikan seluruh kombinasi BIMTEK 4 dan SPAB.

Dasar skenario: [constant arrival rate k6](https://grafana.com/docs/k6/latest/using-k6/scenarios/executors/constant-arrival-rate/) dan [threshold k6](https://grafana.com/docs/k6/latest/using-k6/thresholds/).
