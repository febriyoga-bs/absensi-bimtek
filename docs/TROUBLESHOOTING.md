# Penanganan masalah skalabilitas

Gunakan `X-Request-Id` untuk menghubungkan laporan pengguna dengan log request. Jangan meminta pengguna mengirim password, token challenge, URL upload atau foto peserta ke log publik.

| Gejala | Pemeriksaan dan tindakan |
|---|---|
| Banyak 429 pada WiFi venue | Bandingkan jumlah request per NAT dengan limit global dan IP. Penghitung per instance bukan pengaman terdistribusi. Jangan menaikkan limit sebelum mengukur kapasitas dan kontrol per identitas |
| 503 ringkasan diperbarui | Periksa lease Redis, latensi loader dan TTL. Tunggu lalu coba lagi; jangan membuat loader paralel sebagai respons pertama |
| Cache roster lama | Periksa revisi event, flag migrasi, namespace lingkungan dan koneksi Redis. L1 dapat tertunda 1 detik, fallback 15 detik. Hak tulis tetap dibaca langsung |
| Database timeout atau pool penuh | Periksa pool waiting, jumlah instance, plan, lock wait dan durasi transaksi. Upload tidak boleh memegang koneksi database |
| Proyeksi kosong atau izin error | Pastikan unified aktif, migration ledger lengkap, event_id benar dan role RLS benar. Matikan flag relasional untuk kembali ke pembacaan JSONB |
| Upload ditolak | Periksa umur URL 90 detik, CORS, header If-None-Match/Content-Type, panjang Blob, ukuran 4–180 KB, bucket dan token event/person/session/account |
| PUT kedua 412 | Create-only bekerja. Jangan menghapus bukti agar dapat menimpanya; minta grant baru untuk foto baru |
| Foto hilang setelah kegagalan | Rekonsiliasi attendance dan photo_history sebelum pembersihan. Error commit dapat bersifat ambigu; jangan menghapus objek hanya berdasarkan timeout client |
| Kunci request berbeda payload | Mulai pengiriman baru dengan kunci baru. Jangan memakai ulang kunci untuk foto/catatan berbeda |
| Tidak ada absensi peserta publik | Default memang tertutup. Kedua flag frontend/backend dan jadwal kegiatan harus benar sebelum dibuka |
| Node gagal EPERM pada folder workspace | Jalankan tes di lingkungan dengan akses eksekusi workspace. Pemeriksaan whitespace tidak membuktikan build atau tes lulus |

Dengan `PERF_LOG_ENABLED`, pantau p95/p99 per route dan event, 5xx, 429, cache miss/fallback, pool waiting dan durasi query. Usulan alarm staging: 5xx >1% selama 5 menit, p95 >2 detik, antrean koneksi terus bertambah atau hasil verifier tidak cocok. Tentukan ambang produksi dari hasil staging. Ukur egress melalui panel penyedia; `result_json_bytes` hanya perkiraan JSON aplikasi dan tidak mencakup overhead protokol, kompresi atau seluruh query metadata.
