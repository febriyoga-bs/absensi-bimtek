# Kebijakan file repository dan data lokal

## Yang disimpan di Git

Source `api/`, `client/`, `server/src/`, `shared/`; script maintenance di `scripts/`
dan `server/scripts/`; semua test; schema SQL; konfigurasi deployment;
`package.json`, semua lockfile, dan `.env.example` tanpa rahasia.
Logo, font, dan GeoJSON di `client/public/` adalah aset runtime dan tetap dilacak.
Dokumen teknis di `docs/` serta gambar `docs/panduan-lo/01-login.jpg` tetap ada.
Gambar tersebut dipakai generator panduan, bukan runtime web.

## Yang disimpan lokal

| Lokasi | Pemakai / alasan |
| --- | --- |
| `data/` | CSV peserta/LO dan input impor; `seed-lo` memiliki default lokal `data/lo-pendamping-panitia.csv`. Backup migrasi dan pemetaan juga ditulis di sini. |
| `server/data/` | JSON koreksi satu kali, diberikan sebagai argumen ke `server/scripts/correctSchoolArrival.mjs`; tidak dibaca otomatis oleh runtime atau test. |
| `output/` | Laporan, PDF, spreadsheet, dan hasil audit yang berisi data operasional. |
| `tmp/` | Snapshot, preview, salinan kode lama, dan generator laporan khusus kejadian. |
| `Claude outputs/` | CSV, QR login, dan arsip hasil kerja; tidak dirujuk runtime. |
| `*.local`, `*.local.*`, `backups/`, `uploads/` | Audit pribadi, kredensial hasil impor, backup, dan foto lokal. |

Direktori lokal tidak disertakan dalam clone baru. Siapkan input dari penyimpanan
operasional yang aksesnya dibatasi. Jangan memakai data peserta nyata sebagai
fixture test. Jangan menjalankan script migrasi, seed, atau koreksi hanya untuk
memverifikasi cleanup: script tersebut dapat menulis database.

Untuk seed LO dengan CSV di luar repo:

```powershell
npm --prefix server run seed-lo -- --input "D:/BIMTEK-workspace/data/lo.csv" --password "<password-baru>"
```

Path relatif `--input` dihitung dari direktori kerja proses; `npm --prefix server`
menjalankan script dari `server/`. Path absolut menghindari ambiguitas. Default
lama tetap didukung bila CSV lokal tersedia. Hindari menyimpan password sebenarnya
dalam riwayat terminal bersama atau dokumentasi.

## Script yang dipertahankan dari tmp

- `scripts/docs/create_lo_guide.py`: generator panduan LO dengan `reportlab`.
  Jalankan dari direktori mana saja; memakai gambar di `docs/panduan-lo/` dan
  menulis `output/pdf/Panduan-LO-Absensi-Pelaporan-50-Persen.pdf`. Isi panduan
  merupakan panduan lama dan perlu ditinjau sebelum dibagikan ulang.
- `scripts/compare_attendance.py`: pembanding offline dengan pustaka standar
  Python. Memerlukan JSON workbook berupa nama-sheet ke array baris (baris ketiga
  memuat `Lokasi: ... |`, sheet `LO` khusus) dan snapshot `people`, `roster.lo`,
  `roster.coordinators`, serta opsional `at`. Ini format ekspor lama yang spesifik;
  hasilnya bahan pemeriksaan, bukan keputusan koreksi atau impor otomatis.

```powershell
python scripts/compare_attendance.py --book data/attendance-list.local.json --snapshot data/attendance-web.local.json --output-dir output/comparison
```

Generator ringkasan dengan nama/tanggal/angka kejadian tertanam, generator akun
dengan password tertanam, pembaca HTML dengan path Downloads pribadi, dan salinan
kode lama tetap tersedia lokal dalam `tmp/`, tetapi tidak dipromosikan menjadi
script maintenance. Script maintenance/test yang sudah ada tidak dihapus.

## Pelestarian file saat cleanup

Cleanup menggunakan `git rm --cached`, sehingga file operasional tetap di disk
salinan kerja tempat cleanup dilakukan. Hash seluruh file diperiksa sebelum dan
sesudah. Tidak ada folder kerja pengguna lain yang disentuh.

**Sebelum menarik atau menggabungkan cleanup di komputer lain, salin file
operasional ke folder di luar checkout**, misalnya `D:/BIMTEK-workspace/`.
Git dapat menghapus file tracked ketika commit penghapusan diterapkan di clone
lain. Setelah merge, kembalikan salinannya bila perlu; aturan ignore menjaganya
tetap lokal. Jangan menggunakan `git clean -fdx` pada workspace operasional.

## Audit riwayat dan tindak lanjut terpisah

`scripts/audit_git_history.py` melakukan pemindaian baca-saja seluruh blob yang
terjangkau oleh ref lokal, termasuk isi ZIP/XLSX. Hasil hanya memuat hash blob,
lokasi, kategori, dan jumlah kecocokan. Heuristik bisa salah positif atau melewatkan
rahasia. PDF terkompresi/gambar ditandai untuk pemeriksaan privat; tidak dilakukan
OCR, validasi kredensial live, atau pemeriksaan objek tak terjangkau.

```powershell
python scripts/audit_git_history.py --output tmp/history-audit.local.json
```

Password akun tertanam ditemukan pada generator laporan lokal dan script
`server/scripts/shortenBimtek4NewLo.js` di riwayat. Script maintenance tersebut
kini mewajibkan `BIMTEK_LO_PASSWORD` dari environment sebelum membuka koneksi;
script tidak dijalankan pada database selama cleanup.
Data peserta/kontak juga ada pada input/laporan historis. Penghapusan dari tree
terbaru tidak menghapus versi historis atau mengurangi ukuran clone riwayat lama.
Tinjau dan rotasi kredensial yang terkonfirmasi, periksa siapa yang memakai
password bersama, dan audit akses secara privat. Jangan menyalin nilainya ke PR.
Tidak semua kecocokan merupakan rahasia aktif; tidak ada klaim seluruh kredensial
aman atau seluruh password sudah diganti.

Rewrite riwayat merupakan pekerjaan terpisah yang memerlukan persetujuan eksplisit:
tentukan path/commit sasaran, buat backup terbatas, koordinasikan semua clone dan
branch/PR, bersihkan riwayat dengan alat yang sesuai, lalu tangani cache/fork dan
clone ulang. Cleanup ini tidak merotasi akun, mengubah Supabase, force-push,
merge ke main, atau mencampurkan perbaikan Revit.
