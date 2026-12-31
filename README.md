# AR-NetRack

Visualisasi rack jaringan 12U di atas marker Hiro berbasis WebAR, dilengkapi Mode 3D tanpa kamera, inspector komponen, detail delapan aset low-poly, dan simulasi troubleshooting tiga kasus.

## Isi repositori

| Lokasi | Isi |
|---|---|
| `aplikasi/` | Aplikasi WebAR lokal (HTML, CSS, JavaScript, A-Frame, AR.js, 8 model GLB, render, marker, font, server statis Perl) |
| `blender/` | Skrip prosedural `build_assets.py`, 8 berkas `.blend`, 8 GLB, 8 FBX, 8 render PNG, `laporan_aset.json`, `build.log` |
| `uji/` | Harness uji fungsional CDP `uji_fungsional.pl` dan CLI `cdp.pl` |

Dokumen pribadi, presentasi, manuskrip, bukti tangkapan layar, dan arsip ZIP tidak disertakan dalam repositori ini dan sudah dikecualikan melalui `.gitignore`.

## Menjalankan aplikasi

Tanpa dependensi eksternal dan tanpa backend:

```bash
cd aplikasi
perl serve.pl 8000
```

Buka `http://localhost:8000` di browser. Kamera browser memerlukan `localhost` atau HTTPS. Di laptop tanpa kamera, gunakan tombol **Mode 3D tanpa kamera**.

- Marker yang dipakai: **Hiro 3×3** (`assets/marker-hiro.jpg`), halaman cetak tersedia di `marker.html`.
- Seluruh pustaka A-Frame/AR.js, model GLB, gambar, dan font sudah berada di folder lokal.
- Rute: `#/beranda`, `#/ar`, `#/3d`, `#/detail`, `#/simulasi`, `#/panduan`.

## Fitur

- Mode AR marker Hiro dengan fallback otomatis saat kamera tidak tersedia.
- Mode 3D tanpa kamera dengan kontrol putar, reset, zoom, dan inspector komponen.
- Detail delapan aset low-poly: tujuh komponen dan rak lengkap.
- Simulasi troubleshooting tiga kasus dengan umpan balik, skor 0–100, dan skor terbaik.
- Panduan penggunaan dan halaman cetak marker.

## Ringkasan aset dan pengujian

- **Aset 3D:** 7 aset komponen = 8.552 segitiga, total 589,1 KB GLB; rak lengkap = 10.160 segitiga, 17 material, 658,5 KB GLB.
- **Pengujian fungsional:** 17 kasus otomatis melalui Chrome DevTools Protocol dinyatakan lulus.
- **Deteksi marker AR:** `markerFound=true` dan `tracking=true` tervalidasi melalui kamera sintetis di Chrome headless.
- **Keterbatasan:** tampilan visual AR pada lingkungan headless menunjukkan artefak kompositing; verifikasi visual optimum dan pengujian pada perangkat nyata masih diperlukan.
