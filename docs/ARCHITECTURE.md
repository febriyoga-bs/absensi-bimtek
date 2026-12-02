# Arsitektur BIMTEK dan SPAB

Arsitektur melayani BIMTEK Tahap 3, Tahap 4, dan PKS SPAB melalui aplikasi React/Vite, API Express, PostgreSQL melalui transaction pooler, dan foto privat Cloudflare R2. Perubahan skalabilitas disiapkan sebagai opsi bertahap; aktivasi produksi menunggu pengujian staging.

## Penyimpanan dan pemisahan kegiatan

Setelah cutover, satu schema operasional `public` menampung tabel `event_*`. Tahap 3 memakai `event_id=3`, Tahap 4 `4`, dan SPAB `5`. Arsip Tahap 2 tetap tersedia. Schema sumber lama dipertahankan untuk pemulihan. Metadata `schema_name` tetap menunjuk sumber lama dan tidak diubah menjadi nilai `public` yang sama untuk semua kegiatan.

```mermaid
flowchart TD
  UI[React dan CDN] --> API[Express dan otorisasi kegiatan]
  API --> Cache[Cache metadata bersama opsional]
  API --> Pool[Transaction pooler]
  Pool --> DB[PostgreSQL public event tables dan RLS]
  UI -->|PUT dengan izin singkat dan create only| R2[Foto privat R2]
  API -->|HEAD dan verifikasi awal JPEG| R2
```

Runtime memilih kegiatan sebelum menjalankan query. Setiap transaksi memakai `SET LOCAL app.event_id` dan role `bimtek_app` tanpa BYPASSRLS; key dan foreign key operasional mencakup event. Otorisasi LO tetap memeriksa akun aktif dan penugasan, termasuk aturan sekolah bersama serta perwakilan SPAB. Hasil cache tidak memberikan kewenangan mencatat.

## Relasi inti

```mermaid
erDiagram
  bimtek_events ||--o{ event_people : event_id
  bimtek_events ||--o{ event_sessions : event_id
  event_people ||--o{ event_attendance : person_id
  event_sessions ||--o{ event_attendance : session_id
  event_attendance ||--o{ event_attendance_receipts : attendance_id
  event_assignment_roster ||--o{ event_lo_assignments : projection
  event_assignment_roster ||--o{ event_schools : projection
```

Setiap relasi operasional pada diagram dibatasi event yang sama. JSONB `assignment_roster` tetap menjadi snapshot sumber. Trigger mengisi `event_lo_assignments` dan `event_schools` saat import dalam transaksi yang sama. Ordinal dipertahankan agar sekolah dengan NPSN sama atau entri berulang tidak hilang. Identitas sekolah tidak dipaksakan unik berdasarkan NPSN saja.

Jalur daftar peserta dapat memakai proyeksi melalui `RELATIONAL_ROSTER_ENABLED`. Pencocokan peserta dan pengecualian SPAB tetap memakai algoritme yang ada. Proyeksi ini menormalkan entri penugasan dan sekolah; belum menyimpan seluruh hasil pencocokan person-to-LO. Beberapa jalur laporan, ranking, ekspor, dan validasi kewenangan masih membaca JSONB. Pekerjaan tersebut perlu dinilai dari hasil profiling lanjutan, bukan dianggap sudah dihapus.

## Baca dan cache

Endpoint penugasan pribadi memproyeksikan data sekolah dan fasilitator sesuai akun di PostgreSQL. Daftar peserta tetap memakai pagination 30 baris. Pencarian menunggu 350 ms dan membatalkan request lama; request tanpa cancellation tetap digabungkan selama berjalan. Setelah pencatatan, halaman peserta masih mengambil ulang halaman aktif agar filter, urutan dan izin mengedit catatan tetap konsisten.

Cache bersama opsional memakai Redis REST, namespace lingkungan wajib, event, jenis data, parameter, dan revisi metadata. Cache hanya dipakai untuk metadata roster pelaporan dan ringkasan publik; kontak serta keputusan absensi tidak dicache. Roster menggunakan revisi PostgreSQL yang berubah bersama snapshot; ringkasan publik memakai TTL 10 detik. Ada cache lokal, lease 10 detik, tunggu maksimal 2 detik, pembatas ukuran nilai, dan fallback lokal saat Redis gagal. Perubahan roster dapat terlihat terlambat sampai 1 detik pada cache lokal, atau sampai 15 detik saat fallback. Tidak ada counter cache global yang diperbarui oleh setiap absensi.

## Penulisan absensi dan foto

Alur: validasi identitas dan sesi → kamera serta GPS → upload foto → transaksi attendance dan receipt → hasil. Unique key `(event_id,person_id,session_id)` tetap mencegah duplikasi. Receipt opsional mengikat kunci pengiriman, akun, hash payload, event dan hasil. Pengiriman ulang yang sama mengembalikan hasil tersimpan; kunci yang sama dengan payload berbeda ditolak. Receipt dihapus bersama attendance yang dihapus, sehingga tidak memunculkan keberhasilan untuk catatan yang sudah dihapus.

Transaksi receipt hanya mencakup lock per kunci pengiriman, penulisan attendance dan receipt. Upload dan analisis GPS berlangsung sebelumnya. Tidak ada lock satu baris untuk seluruh event. Pemeriksaan sesi, role, venue aktif, dan profil peserta juga dilakukan pada penulisan selfie terakhir.

Foto direct upload memiliki URL PUT 90 detik, tiket 300 detik, nama acak, batas panjang yang ditandatangani, Content-Type JPEG dan `If-None-Match: *` yang ditandatangani. URL tidak dapat menimpa objek yang masih ada. Tiket terikat event, orang, sesi dan akun; server memeriksa ukuran, tipe dan awal JPEG sebelum menerima referensi. Tiket foto tidak dapat digunakan sebagai challenge absensi. Bucket tetap privat. Berkas tanpa attendance memerlukan rekonsiliasi orphan; jangan memasang lifecycle penghapusan ke seluruh prefix `direct` karena juga berisi bukti yang sah.

Dasar protokol: [Redis REST](https://upstash.com/docs/redis/features/restapi), [operasi kondisional R2](https://developers.cloudflare.com/r2/api/s3/conditional-operations/), dan [kompatibilitas S3 R2](https://developers.cloudflare.com/r2/api/s3/api/). Pengujian browser dan bucket staging tetap wajib.
