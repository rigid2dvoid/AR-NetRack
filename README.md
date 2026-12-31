# AR-NetRack

Eksplorasi 3D rack jaringan 12U per komponen dan visualisasi marker Augmented Reality di browser. Aplikasi berjalan statis tanpa backend dan tanpa layanan cloud.

## Isi repositori

| Lokasi | Isi |
|---|---|
| `aplikasi/` | Aplikasi web lokal: Mode 3D, Mode AR, Katalog, Panduan, 8 model GLB, render, marker, font, server statis Perl |
| `blender/` | Skrip prosedural `build_assets.py`, 8 berkas `.blend`, 8 GLB, 8 FBX, 8 render PNG, `laporan_aset.json`, `build.log` |
| `uji/` | Harness uji fungsional CDP `uji_fungsional.pl` dan CLI `cdp.pl` |

Dokumen pribadi, presentasi, manuskrip, bukti tangkapan layar, dan arsip ZIP tidak disertakan dalam repositori ini dan sudah dikecualikan melalui `.gitignore`.

## Menjalankan aplikasi

Tanpa dependensi eksternal:

```bash
cd aplikasi
perl serve.pl 8000
```

Buka `http://localhost:8000` di browser. Kamera browser memerlukan `localhost` atau HTTPS. Seluruh pustaka A-Frame/AR.js, model GLB, gambar, dan font sudah berada di folder lokal.

## Halaman dan fitur

- **Mode 3D (`#/3d`)** — halaman utama, tanpa kamera. Rak lengkap tampil tersusun dan berwarna. Panel kanan menyediakan 8 pilihan tampilan: Rak Lengkap, Rack 12U, Patch Panel, Switch, Router, Server 1U, Access Point, dan Kabel UTP. Setiap pilihan memuat model GLB komponen tersebut secara terpisah, lengkap dengan deskripsi, fungsi dalam server, spesifikasi, jumlah segitiga, material, dimensi, dan ukuran GLB. Model dapat diputar, di-zoom, di-reset, dan dibuka layar penuh.
- **Katalog (`#/katalog`)** — katalog delapan aset 3D beserta gambar, statistik, dan penjelasan fungsi masing-masing komponen di dalam server atau jaringan. Klik kartu untuk membuka komponen itu langsung di Mode 3D.
- **Mode AR (`#/ar`)** — satu-satunya halaman yang mengakses kamera. Menggunakan marker Hiro 3×3 untuk menampilkan rak lengkap. Jika kamera tidak tersedia, tersedia fallback menuju Mode 3D.
- **Panduan (`#/panduan`)** — langkah penggunaan, marker Hiro, halaman cetak marker, tips, dan cara menjalankan server lokal.

Rute lama `#/beranda`, `#/detail`, dan `#/simulasi` otomatis diarahkan ke `#/3d`.

## Model 3D

- 7 aset komponen: 8.552 segitiga, total 589,1 KB GLB.
- Rak lengkap: 10.160 segitiga, 17 material, 658,5 KB GLB.
- Format tersedia: `.blend`, `.glb`, `.fbx`, dan render PNG di folder `blender/`.
- Semua model dibuat prosedural di Blender 5.2.3 LTS dengan `blender/scripts/build_assets.py`.

## Galeri aset 3D

<table>
  <tr>
    <td align="center"><img src="blender/renders/rak_lengkap_hero.png" alt="Render rak jaringan 12U lengkap" width="360"><br><b>Rak Lengkap 12U</b><br>10.160 segitiga · 17 material</td>
    <td align="center"><img src="blender/renders/aset_rack_12u.png" alt="Render Rack 12U" width="240"><br><b>Rack 12U</b><br>3.120 segitiga · 8 material</td>
  </tr>
  <tr>
    <td align="center"><img src="blender/renders/aset_patch_panel.png" alt="Render Patch Panel 24 Port" width="240"><br><b>Patch Panel 24 Port</b><br>1.144 segitiga · 8 material</td>
    <td align="center"><img src="blender/renders/aset_switch_24.png" alt="Render Switch 24 Port" width="240"><br><b>Switch 24 Port</b><br>1.312 segitiga · 9 material</td>
  </tr>
  <tr>
    <td align="center"><img src="blender/renders/aset_router.png" alt="Render Router" width="240"><br><b>Router</b><br>656 segitiga · 10 material</td>
    <td align="center"><img src="blender/renders/aset_server_1u.png" alt="Render Server 1U" width="240"><br><b>Server 1U</b><br>812 segitiga · 11 material</td>
  </tr>
  <tr>
    <td align="center"><img src="blender/renders/aset_access_point.png" alt="Render Access Point WiFi 6" width="240"><br><b>Access Point WiFi 6</b><br>624 segitiga · 6 material</td>
    <td align="center"><img src="blender/renders/aset_kabel_utp.png" alt="Render Kabel UTP" width="240"><br><b>Kabel UTP &amp; Patch Cord</b><br>884 segitiga · 4 material</td>
  </tr>
</table>

## Pengujian

Harness uji fungsional menggunakan Chrome DevTools Protocol:

```bash
# Terminal 1: server lokal
cd aplikasi && perl serve.pl 8765

# Terminal 2: setelah Chrome dengan remote debugging port 9222 tersedia
perl uji/uji_fungsional.pl
```

Cakupan pengujian mencakup pemuatan halaman, perpindahan komponen Mode 3D, pemuatan 8 model GLB, Mode AR tanpa kebocoran kamera ke halaman non-AR, Panduan, navigasi mobile, dan status server.

## Keterbatasan

Tampilan visual AR pada lingkungan Chrome headless menunjukkan artefak kompositing. Verifikasi visual optimum dan pengujian pada perangkat nyata dengan kamera serta marker tercetak masih diperlukan.
