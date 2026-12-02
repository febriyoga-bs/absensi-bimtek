# Pemulihan perubahan skalabilitas

Mulai dengan membatasi perubahan baru dan menjaga backup serta seluruh catatan yang sudah diterima. Kode kompatibel tetap menggunakan tabel attendance yang sama; mematikan fitur tambahan tidak menghapus data tersebut.

## Mematikan opsi baru

1. Matikan flag frontend absensi publik dan direct upload lalu build ulang jika perlu. Matikan backend terkait setelah request yang sedang berjalan selesai.
2. Matikan `RELATIONAL_ROSTER_ENABLED` untuk kembali ke JSONB. Tabel proyeksi dan trigger boleh tetap ada; jangan menghapus snapshot atau proyeksi saat ada import aktif.
3. Matikan `SHARED_CACHE_ENABLED`; cache lokal tetap bekerja dan data lama Redis berakhir menurut TTL. Tidak perlu FLUSHALL.
4. Setelah semua pengiriman selesai, matikan `ATTENDANCE_IDEMPOTENCY_ENABLED` jika diperlukan. Attendance tetap tersimpan, tetapi retry selanjutnya dapat kembali menghasilkan 409. Pertahankan tabel receipt untuk investigasi.
5. Periksa jumlah attendance, status, foto dan hak akses pada semua kegiatan.

Jika ada ketidakcocokan projection, matikan jalur relasional, hentikan import, dan periksa parity. Untuk membuat ulang projection pada staging, panggil fungsi refresh dengan snapshot kegiatan yang sama dalam satu transaksi lalu periksa hasil; jangan memodifikasi baris proyeksi secara manual di produksi.

## Pemulihan penyatuan schema

Ikuti [panduan penyatuan](MIGRASI-SATU-SKEMA.md). Sebelum ada penulisan baru, penanda dapat dikembalikan menurut prosedur cutover. Setelah ada penulisan unified, mengubah penanda saja dapat menyembunyikan attendance baru. Rekonsiliasi seluruh delta atau pulihkan backup beserta perubahan sesudah backup. Jangan menghapus schema lama sebagai bagian dari rollback rutin.

Penghapusan index/tabel tambahan bukan syarat rollback kode. Rencanakan terpisah setelah masa verifikasi agar tidak mengambil lock yang mengganggu kegiatan. Tidak ada script rollback destruktif otomatis dalam roadmap ini.
