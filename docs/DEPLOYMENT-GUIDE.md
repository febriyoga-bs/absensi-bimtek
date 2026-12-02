# Panduan penerapan skalabilitas

Belum ada deployment produksi dalam pekerjaan ini. Siapkan deployment preview/staging, database terpisah, namespace cache terpisah, JWT_SECRET terpisah, dan bucket R2 staging. Jangan menggunakan credential produksi untuk load test.

## Konfigurasi bertahap

| Variabel | Default | Syarat aktivasi |
|---|---|---|
| `RELATIONAL_ROSTER_ENABLED` | off | Unified aktif, migrasi tambahan dan parity lulus |
| `SHARED_CACHE_ENABLED` | off | Migrasi revisi, Redis staging, pengujian lease/outage |
| `CACHE_NAMESPACE` | kosong | Wajib unik per lingkungan ketika shared cache aktif |
| `UPSTASH_REDIS_REST_URL` dan token | kosong | Secret backend; tidak boleh memakai awalan VITE |
| `ATTENDANCE_IDEMPOTENCY_ENABLED` | off | Migrasi receipt, tes concurrency dan retry lulus |
| `DIRECT_PHOTO_UPLOAD_ENABLED` | off | R2 privat dan CORS serta uji create-only lulus |
| `VITE_DIRECT_PHOTO_UPLOAD` | off | Build frontend khusus direct upload; backend sudah siap |
| `PUBLIC_SELF_CHECK_IN_ENABLED` | off | Keputusan operasional membuka absensi mandiri |
| `VITE_PUBLIC_SELF_CHECK_IN` | off | Membuka route frontend `/absen/peserta` dan `/absen/panitia` |
| `PERF_LOG_ENABLED` | off | Pengumpulan log durasi, query dan cache |
| `PERF_RESULT_BYTES` | off | Audit terbatas ukuran JSON hasil query |
| `SCALABILITY_STAGING` | kosong | Hanya staging; nilai `I_CONFIRM_NON_PRODUCTION` membuka guard test |

Perubahan variabel VITE memerlukan build baru. Jangan membuka frontend absensi publik sebelum backend dan prosedur kegiatan siap. Jangan menambah marker staging pada produksi.

## R2 dan jaringan venue

Atur CORS bucket staging hanya untuk origin preview yang dipercaya, metode PUT, dan header `Content-Type` serta `If-None-Match`. Browser menentukan Content-Length dari Blob; jangan mengirimnya sebagai header JavaScript manual. Uji Chrome dan Safari, kesesuaian ukuran, JPEG, penolakan overwrite, tiket kedaluwarsa, perubahan event/akun dan pembacaan privat. Bukti foto tidak memiliki lifecycle penghapusan otomatis. Rekonsiliasi orphan harus memeriksa `photo_path` dan seluruh `photo_history` sebelum menghapus objek.

Rate limit IP tetap per instance dan best effort. Default global 3.000 request/menit serta IP_RATE_LIMIT 2.000 tidak cukup untuk 5.000 peserta melalui satu NAT dalam satu menit. Pada staging, untuk skenario lengkap dengan replay/direct upload, mulai evaluasi `VENUE_NAT_RATE_LIMIT=40000` dan `IP_RATE_LIMIT=30000`; angka ini konfigurasi uji, bukan rekomendasi keamanan produksi. Ukur abuse control per identitas serta pembatas infrastruktur sebelum memilih nilai produksi. Pool tetap kecil per instance; menaikkan limit IP tidak menambah kapasitas database.

## Urutan rilis

1. Luluskan tes dan build; pulihkan backup ke staging.
2. Verifikasi dan terapkan penyatuan schema pada staging menurut panduannya.
3. Dry run dan apply migrasi tambahan; simpan hasil parity dan plan.
4. Deploy preview dengan semua opsi baru off; bandingkan perilaku lama.
5. Aktifkan satu opsi pada staging, ukur, lalu lanjutkan opsi berikutnya.
6. Uji beban bertahap, rekonsiliasi database dan bukti foto.
7. Siapkan keputusan rilis dengan metrik serta rencana pemulihan. Deployment produksi adalah tindakan terpisah.
