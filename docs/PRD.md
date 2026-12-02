# Kebutuhan skalabilitas BIMTEK dan SPAB

Tujuan perubahan adalah menekan pembacaan roster berulang dan menjaga pencatatan absensi saat 100 LO aktif bersamaan atau 5.000 peserta melakukan absensi mandiri dalam 1–5 menit. Angka tersebut adalah target penerimaan yang harus dibuktikan di staging.

## Perilaku wajib

- Tahap 3, Tahap 4 dan SPAB memakai satu schema operasional dengan pemisahan event pada database dan API.
- Kode peserta, NPSN, username dan ID yang sama pada event berbeda tidak mencampur data.
- Akun LO hanya mencatat peserta sesuai penugasan dan venue. Melihat ringkasan kegiatan lain tidak memberikan akses tulis.
- Perwakilan sekolah, identitas yang dikoreksi, riwayat foto, catatan, berhalangan hadir dan pengulangan setelah ditolak tetap mengikuti aturan sebelumnya.
- Import admin memperbarui snapshot serta proyeksi secara atomik. GET daftar peserta tidak mengubah rekap kedatangan.
- Pengiriman ulang identik dapat mengembalikan bukti transaksi yang sama. Payload berbeda tidak boleh mengambil alih kunci transaksi lama.
- Foto tetap privat, berasal dari alur kamera, dan tidak memberi izin menimpa bukti sebelumnya.
- Absensi publik dan upload langsung tetap nonaktif secara default. Aktivasi frontend dan backend harus selaras.

## Penerimaan kinerja

| Skenario | Target penerimaan |
|---|---|
| 100 LO | 100 akun berbeda membaca halaman peserta selama jendela pengujian |
| Absensi mandiri | 5.000 peserta unik selesai dalam jendela 60 detik atau 300 detik; laporkan waktu terakhir selesai termasuk drain |
| Data tersimpan | 5.000 catatan diterima, 5.000 orang unik, tidak ada catatan hilang atau duplikat |
| Replay | 5.000 pengiriman ulang menghasilkan waktu dan status yang sama |
| Latensi API | Usulan p95 <2 detik dan p99 <5 detik; sesuaikan hanya dengan keputusan yang dicatat |
| Perjalanan absensi | Usulan p95 <10 detik dari challenge sampai hasil; tidak termasuk interaksi kamera manusia |
| Error dan antrean | Tidak ada error HTTP atau dropped iteration pada uji penerimaan |
| Egress | Bandingkan periode dan beban yang sama; target historis 1–2 GB per kegiatan belum terverifikasi |

K6 menjadwalkan kedatangan selama jendela tersebut; keberhasilan threshold hitungan saja tidak membuktikan seluruh transaksi selesai sebelum akhir jendela. Catat waktu penyelesaian terakhir. Foto 50–150 KB menghasilkan estimasi upload 250–750 MB untuk 5.000 orang, belum termasuk retry dan pembacaan foto. Ukuran JPEG serta mutu watermark perlu diperiksa pada perangkat nyata.

## Batas rilis

Perubahan kode tanpa eksekusi tes bukan penerimaan rilis. Full test, build frontend, parity pada salinan BIMTEK 4, isolasi event, pengujian R2/CORS, uji beban dan rekonsiliasi database harus lulus sebelum fitur diaktifkan. Tidak termasuk deploy produksi, pembelian layanan, penghapusan schema lama, atau uji beban ke produksi.
