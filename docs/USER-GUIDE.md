# Panduan pengguna BIMTEK dan SPAB

Pemilihan kegiatan menentukan data yang ditampilkan dan tempat absensi dicatat. Pastikan nama kegiatan benar sebelum mencatat. Penyatuan schema tidak menggabungkan peserta, hak akses atau hasil absensi antar kegiatan.

## LO

Login di `/admin/login`, pilih kegiatan yang memiliki penugasan Anda, lalu buka **Absenkan Peserta**. Filter awal memilih binaan Anda. Pencarian menunggu sesaat setelah Anda berhenti mengetik. Melihat daftar milik LO lain tidak mengizinkan Anda mencatat peserta tersebut.

Saat sesi aktif, pilih peserta, periksa nama yang hadir termasuk perwakilan sekolah, ambil foto, tulis catatan lalu kirim. Jika koneksi terputus, coba kirim ulang pada layar yang sama. Bila fitur receipt telah diaktifkan, pengiriman identik mengembalikan hasil yang sama. Setelah challenge kedaluwarsa, mulai proses baru dan periksa status peserta terlebih dahulu.

Status **Mundur/Berhalangan Hadir** tetap membutuhkan alasan dan tidak membutuhkan foto. Jika kemudian hadir, peserta dapat dicatat dengan foto menurut aturan sesi dan venue. LO melakukan absensi dirinya di **Absen Saya** dengan kamera dan GPS. Data arsip tetap dapat dibaca sesuai kewenangan, tetapi tidak dicatat ulang.

## Peserta

Pada pengaturan default, pencatatan peserta tetap melalui LO. Jika panitia mengaktifkan absensi mandiri, gunakan tautan `/absen/peserta?event=ID_KEGIATAN` yang dibagikan panitia. Masukkan kode atau NPSN, pilih identitas yang benar, izinkan kamera dan lokasi, pastikan sesi aktif, lalu ambil foto dan kirim. Simpan hasil yang menampilkan nama, sesi, waktu dan status.

Jangan memilih profil orang lain atau mengganti nama perwakilan sendiri. Hubungi LO jika identitas tidak sesuai. Foto dan lokasi dapat memerlukan pemeriksaan panitia; status menunggu verifikasi bukan berarti catatan hilang. Jika sudah tercatat, periksa hasil sebelum memulai pengiriman baru.

## Admin

Kelola kegiatan, sesi, peserta, akun dan penugasan menggunakan menu yang tersedia. Import roster memperbarui proyeksi internal secara otomatis setelah migrasi tambahan; tidak ada langkah manual untuk mengedit tabel proyeksi. Import kedatangan tetap menjadi pekerjaan admin. Verifikasi jumlah dan perwakilan setelah import serta gunakan Audit Data bila ada identitas ambigu.

Jangan mengaktifkan absensi mandiri di tengah kegiatan tanpa pemberitahuan dan pengujian perangkat. Perubahan hak akses, status resmi, catatan dan penghapusan absensi tetap memakai aturan aplikasi. Hubungi pengelola teknis bila terjadi banyak penolakan, timeout atau foto tidak tampil.
