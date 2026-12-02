# Panduan database dan migrasi skalabilitas

Mulai dari backup konsisten dan salinan staging yang dapat dipulihkan. Ikuti [migrasi satu schema](MIGRASI-SATU-SKEMA.md) terlebih dahulu; migration skalabilitas memerlukan penanda unified aktif. Jangan menjalankan script skalabilitas dengan koneksi produksi.

## Perubahan tambahan

| File | Perubahan |
|---|---|
| `001-roster-projection.sql` | Penugasan dan sekolah relasional, RLS, trigger, backfill, verifikasi EXCEPT ALL dua arah |
| `002-read-indexes.sql` | Lookup penugasan, sekolah, percobaan per peserta, dan lokasi absensi sebelumnya |
| `003-cache-revisions.sql` | Revisi metadata roster per kegiatan; tidak disentuh pada setiap absensi |
| `004-attendance-receipts.sql` | Receipt pengiriman ulang, RLS, dan foreign key attendance dengan penghapusan berantai |

Tidak ada DROP schema atau penghapusan data sumber. Trigger proyeksi menggunakan fungsi SECURITY DEFINER dengan search_path tetap dan EXECUTE dicabut dari PUBLIC. Role runtime hanya membaca proyeksi. Perubahan snapshot menjadi jalur tulis tunggal proyeksi.

## Perintah staging

Dari root repository, isi variabel lingkungan secara privat:

```powershell
$env:SCALABILITY_STAGING='I_CONFIRM_NON_PRODUCTION'
# Isi STAGING_DATABASE_URL melalui penyimpanan rahasia atau environment lokal.
node server/scripts/migrate-scalability.js --dry-run
node server/scripts/migrate-scalability.js --apply
```

Runner tidak memakai fallback `DATABASE_URL`. Dry run tetap mengambil lock dan mengerjakan backfill sebelum ROLLBACK, sehingga jalankan pada salinan staging. Setiap migrasi tercatat di `public.scalability_migrations`; eksekusi berikutnya melewati migrasi tercatat. Seluruh batch menggunakan transaksi, advisory lock migrasi, lock timeout 5 detik dan statement timeout 120 detik.

CREATE INDEX reguler di sini cocok untuk jendela maintenance staging; tidak memakai CONCURRENTLY karena berada dalam transaksi. Periksa `pg_indexes` dan execution plan agar tidak membuat index yang ekuivalen dengan index tambahan milik operator. Gunakan `server/scripts/staging-query-plans.sql` dan kemudian EXPLAIN ANALYZE hanya pada staging dengan parameter representatif.

## Verifikasi

Periksa jumlah dan checksum saat migrasi satu schema, kemudian jalankan tes proyeksi dan endpoint yang sama dengan flag relasional mati serta hidup. Bandingkan seluruh halaman dan kombinasi event, LO, venue, role, sekolah bersama, perwakilan, status kedatangan dan status absensi. Jalankan import/koreksi pada staging dan pastikan proyeksi berubah dalam commit yang sama serta rollback tidak menyisakan proyeksi baru. Test fixture otomatis mencakup subset tersebut dan tidak menggantikan parity atas data BIMTEK 4.

Backup harus mencakup metadata kegiatan, akun, snapshot, attendance, foto/referensi dan perubahan sejak backup. Jangan menyalin ulang schema lama setelah attendance baru masuk ke tabel unified tanpa rekonsiliasi.
