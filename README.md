# TempoSlide

TempoSlide membantu mahasiswa melatih presentasi dengan naskah dan target waktu per slide. Saat latihan selesai, rekap menunjukkan slide yang melewati target dan bagian yang belum memiliki waktu tercatat.

![Naskah presentasi fiktif di tengah latihan](docs/berjalan.jpg)

[Tampilan awal](docs/awal.jpg) · [Validasi form](docs/validasi.jpg) · [Tampilan ponsel](docs/ponsel.jpg) · [Rekap latihan](docs/rekap.jpg)

## Cara menjalankan

Ekstrak ZIP lalu buka **TempoSlide.html** di Chrome atau Edge versi modern. Seluruh komponen sudah ada di satu HTML. Internet, Node.js, dan Python hanya diperlukan jika kamu hendak memasang perangkat untuk membangun ulang atau menjalankan tes.

1. **Tambah slide** dan isi judul, target detik, serta naskah. Gunakan tombol panah di susunan untuk mengubah urutan. Klik judul slide untuk melihat atau mengubah naskah. **Muat contoh fiktif** berisi tiga slide siap dilatih.
2. Klik **Mulai latihan**. Gunakan **Sebelumnya**, **Berikutnya**, atau pilih slide pada daftar untuk berpindah. **Jeda** menghentikan timer. **Lanjutkan** memulai pengukuran kembali pada slide yang dipilih. Mencapai target memberi umpan balik tanpa mengakhiri latihan.
3. Klik **Akhiri latihan** untuk melihat total waktu aktif dan durasi per slide. **Unduh CSV** menyimpan durasi aktual dan selisih dalam milidetik. **Latihan ulang** memakai naskah yang sama dengan waktu baru. **Kembali ke naskah** memungkinkan perubahan isi dan urutan setelah rekap dilepas dengan konfirmasi.

## Contoh dan bentuk keluaran

Contoh bawaan adalah naskah fiktif tentang latihan pengujian aplikasi perpustakaan. Targetnya 35 detik untuk pembukaan, 50 detik untuk skenario uji, dan 35 detik untuk penutup. Total target 02:00. Jika pembukaan terukur 37,550 detik, CSV mencatat aktual `37550` dan selisih `2550` dengan status **Lewat target**.

| Slide | Target | Contoh aktual | Status |
| --- | ---: | ---: | --- |
| Pembukaan dan konteks | 35 dtk | 37,550 dtk | Lewat target |
| Satu skenario uji | 50 dtk | 1,500 dtk | Di bawah target |
| Temuan dan penutup | 35 dtk | 0,000 dtk | Belum tercatat |

CSV memakai UTF-8 dengan BOM. Tanda kutip dan koma dalam judul ditangani. Judul yang diawali karakter yang dapat dibaca sebagai formula spreadsheet diberi apostrof. Sel selisih dikosongkan untuk slide yang belum memiliki waktu tercatat.

## Cara timer bekerja

**Jaminan waktu aktif.** Setiap rentang waktu yang teramati saat timer berjalan dibebankan pada satu slide. Pindah slide menutup rentang lama sebelum memulai yang baru. Jeda berhenti menghitung, kembali ke slide lama menambah durasinya, dan muat ulang memulihkan latihan sebagai **Dijeda**. Waktu ketika sesi sedang dijeda atau halaman tertutup tidak ditambahkan saat pemulihan.

Timer memakai selisih `performance.now()` dalam milidetik, sedangkan interval 125 ms hanya memperbarui layar. Saat browser melaporkan halaman tersembunyi atau akan ditinggalkan, aplikasi menjeda latihan dan mencoba menyimpan perubahan. Naskah dan waktu disimpan sebagai satu snapshot `localStorage`. Saat latihan aktif, checkpoint juga dibuat kira-kira tiap detik selama callback masih dijalankan. Jika browser dihentikan mendadak, waktu sesudah checkpoint terakhir dapat hilang. Jika penyimpanan gagal, aplikasi menampilkan pesan dan rekap masih dapat diunduh selama halaman tetap terbuka. Gunakan satu tab untuk setiap sesi. Perubahan simpanan dari tab lain yang terdeteksi menghalangi penimpaan otomatis. [Jam Performance.now di MDN](https://developer.mozilla.org/en-US/docs/Web/API/Performance/now) · [Perubahan visibilitas halaman di MDN](https://developer.mozilla.org/en-US/docs/Web/API/Document/visibilitychange_event)

TempoSlide mengukur waktu aktif yang kamu kendalikan, termasuk diam saat timer berjalan. Aplikasi mendukung hingga 24 slide, target 1–3.600 detik per slide, dan 6.000 karakter naskah per slide. Satu sesi dan satu rekap terakhir tersedia sesuai profil browser dan lokasi berkas.

## Struktur dan pengujian

| Bagian | Peran |
| --- | --- |
| `src/core.ts` | Mesin timer TypeScript, validasi latihan dan pemulihan, ekspor CSV |
| `src/app.js` | Editor slide, tampilan latihan, visibilitas halaman, dan penyimpanan |
| `src/page.html`, `src/style.css` | Markup dan tata letak responsif |
| `tsconfig.json`, `build.py` | Kompilasi dan perakitan HTML siap buka |
| `tests/core.test.cjs`, `tests/browser.py` | Tes logika dan integrasi browser offline |

Untuk membangun ulang dari source, siapkan Node.js 20+ dan Python 3.10+.

```sh
npm ci
npm run build
npm run check
npm test
python3 -m pip install -r requirements-test.txt
python3 -m playwright install chromium
python3 -B tests/browser.py
```

Untuk Windows, jalankan `py -3` sebagai pengganti `python3`. Skrip npm build dan check mengandalkan perintah `python3`. Bila hanya perintah `py` yang tersedia, jalankan `npx tsc` lalu `py -3 -B build.py` atau `py -3 -B build.py --check`. `TEMPOSLIDE_CHROMIUM` dapat menunjuk binary Chromium yang terpasang, dan `TEMPOSLIDE_SCREENSHOTS` menunjuk folder tujuan tangkapan layar tes.

Jam tes browser dikendalikan agar durasi bisa dibandingkan tepat. Skenario tab tersembunyi mengirim event visibilitas di Chromium, lalu membuka ulang halaman untuk memeriksa snapshot yang benar-benar disimpan. Skenario kuota mensimulasikan kegagalan tulis browser.

Pada 5 Desember 2026, kompilasi TypeScript, pemeriksaan kecocokan HTML, tujuh tes Node.js, dan empat tes Chromium Linux lulus. Chromium membuka HTML dalam keadaan offline. Pengujian memeriksa CSV 39.050 ms pada skenario dengan jeda dan kembali ke slide awal, pemulihan setelah halaman tersembunyi dan dimuat ulang, validasi serta perubahan urutan slide, dan ekspor ketika penyimpanan browser disimulasikan penuh.
