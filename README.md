# CmryForge

**Live Web App:** https://cmryforge.vercel.app

**CmryForge** adalah aplikasi web *client-side* untuk menempa dan membungkus video **1080p (30fps & 60fps)** sebelum di-upload ke **TikTok Web**, agar ketajaman, detail mikro, warna, dan audio hasil edit tetap terjaga tanpa terkompres secara agresif oleh server TikTok dan tanpa memicu *auto-private*.

Seluruh proses berjalan **100% lokal di browser** (HP maupun Laptop) menggunakan **WebCodecs GPU**, **WebGL2**, **Mediabunny**, dan **FFmpeg WebAssembly** — video Anda tidak pernah di-upload ke server pihak ketiga.

---

## Preview Aplikasi

### 1. Halaman Utama & Upload Dropzone
![CmryForge Landing & Dropzone](docs/screenshots/preview-landing.jpg)

### 2. Workspace Mastering — Turbo GPU (WebCodecs + WebGL2)
![CmryForge Turbo GPU Workspace](docs/screenshots/preview-gpu.jpg)

### 3. Workspace Mastering — FFmpeg x264 Master (Forge HQ Lokal)
![CmryForge FFmpeg x264 Master Workspace](docs/screenshots/preview-ffmpeg.jpg)

### 4. Inspeksi Metadata & Kontainer Real-Time
![CmryForge Metadata & Container Inspector](docs/screenshots/preview-metadata.png)

---

## Fitur Utama

- **Smart Direct Copy (`H.264 ≤ 1080p`) → `MPEG-TS (.mp4)`**
  - Jika video input sudah berformat `H.264 (AVC)` ≤ `1080p`, bitstream video & audio `AAC` disalin **100% utuh (*zero re-encode*)** dalam **< 1 detik** ke kontainer `Annex-B MPEG-TS` ber-ekstensi `.mp4` (`-bsf:v h264_mp4toannexb -f mpegts`), sehingga bebas dari pemangkasan bitrate header `moov` TikTok Web dan bebas manipulasi `stts` palsu.
- **2 Engine Mastering untuk Video HEVC / 4K / Re-Encode:**
  1. **Turbo GPU (WebCodecs + WebGL2):** Memanfaatkan *hardware encoder* GPU browser (`avc1` High Profile) dengan shader **WebGL2 3×3 Contrast-Adaptive Sharpening (CAS)** *pixel-exact* (`1:1`) yang menghindari blur macroblock `codedWidth`.
  2. **FFmpeg x264 Master (Multi-Thread WASM):** Menggunakan `@ffmpeg/core-mt` lokal (`SharedArrayBuffer` COOP/COEP) dengan tuning **`Forge HQ Lokal`** (`12–20 Mbps`, `maxrate 2×`, `CRF 16`, `Level 5.0`, `0 B-frames`, GOP tepat 2 detik, `timescale 15360`, dan `BT.709 TV-Range`).
- **Auto-Detect & Lock Frame Rate (30fps / 60fps CFR):** Membaca FPS asli secara instan lalu mengunci *Constant Frame Rate* agar gerakan tetap halus.
- **Audio Preservation:** Menyalin langsung audio `AAC` (*direct copy*) atau mengonversi otomatis audio non-AAC tanpa kehilangan suara pada `H.265/HEVC` maupun browser tanpa *AudioEncoder AAC*.
- **Inspeksi Metadata Real-Time & Pratinjau:** Membandingkan kontainer, resolusi, FPS, bitrate, codec, color space, audio stream, ukuran file, serta memutar pratinjau MP4 sebelum diunduh.
- **Dukungan Akses LAN HP & Laptop:** Sudah dikonfigurasi dengan `--host` dan opsional mode HTTPS (`dev:https`) untuk pengujian langsung di HP dalam satu jaringan Wi-Fi.

---

## Teknologi yang Digunakan

- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS v4, Lucide Icons
- **Media & GPU Pipeline:**
  - [`mediabunny`](https://www.npmjs.com/package/mediabunny) (demuxing instan, frame-rate metrics, WebCodecs `Conversion` API, MP4 muxer)
  - [`@ffmpeg/ffmpeg`](https://www.npmjs.com/package/@ffmpeg/ffmpeg) + `@ffmpeg/core` & `@ffmpeg/core-mt` (MPEG-TS remux & `libx264` Multi-Thread WASM)
  - **WebGL2** (*3×3 luma CAS sharpening shader*)

---

## Struktur Proyek

```text
CmryForge/
├── public/                     # Diisi otomatis oleh postinstall (ffmpeg & ffmpeg-mt)
├── scripts/
│   └── copy-ffmpeg-cores.mjs   # Menyalin core FFmpeg WASM dari node_modules
├── src/
│   ├── components/
│   │   ├── MetadataInspector.tsx   # Tabel perbandingan metadata asli vs hasil
│   │   ├── PipelinePreviewCard.tsx # Kartu alur pembungkusan interaktif 3 tahap
│   │   └── SegmentedControl.tsx    # Kontrol segmen ber-indikator geser Cobalt Blue
│   ├── lib/
│   │   ├── ffmpegEncoder.ts        # Smart Direct Copy, MPEG-TS remux, & FFmpeg x264 Forge HQ
│   │   └── webcodecsEncoder.ts     # WebCodecs GPU encoder, WebGL2 CAS shader, & fast probe
│   ├── App.tsx                     # Antarmuka workspace, kontrol preset, & monitor pratinjau
│   ├── main.tsx
│   ├── style.css                   # Tema Deep Ink & Midnight Cobalt, spotlight, & animasi
│   └── types.ts
├── index.html
├── package.json
├── vercel.json                 # Header COOP/COEP untuk deploy gratis di Vercel
└── vite.config.ts              # Konfigurasi dev/preview server & isolasi SharedArrayBuffer
```

---

## Menjalankan Secara Lokal

### 1. Instalasi Dependensi
```bash
npm install
```
> Script `postinstall` akan otomatis menyalin `@ffmpeg/core` dan `@ffmpeg/core-mt` ke `public/ffmpeg/` dan `public/ffmpeg-mt/`.

### 2. Jalankan Mode Development (Laptop & HP via LAN)
```bash
npm run dev
```
- Di Laptop: buka `http://localhost:5173/`
- Di HP (satu jaringan Wi-Fi): buka alamat Network yang tampil di terminal (misal `http://192.168.x.x:5173/`).
- Jika butuh HTTPS di jaringan lokal (agar *SharedArrayBuffer* / *WebCodecs* aktif penuh di browser HP):
  ```bash
  npm run dev:https
  ```

### 3. Build Produksi
```bash
npm run build
```

---

## Cara Upload ke TikTok Web agar Tetap HD & Aman Publik

1. Proses video Anda di **CmryForge** lalu klik **1. Download File (.mp4)**.
   *(Karena file memakai pembungkus `MPEG-TS`, sebagian galeri HP tidak menampilkan thumbnail — pilih file langsung dari folder **Files / Downloads**).*
2. Buka **TikTok Web** (`https://www.tiktok.com/tiktokstudio/upload`) lewat browser Laptop atau Chrome/Safari HP (aktifkan **Situs Desktop**).
3. Upload file, set privasi awal ke **Only Me (Private)**, lalu klik **Post**.
4. **Tunggu 30–60 detik** hingga pemrosesan selesai, lalu ubah privasi ke **Everyone (Public)** tanpa menambahkan filter/stiker/musik bawaan editor TikTok.

---

## Lisensi

Proyek ini dibuat untuk kebutuhan *video mastering* lokal dan bebas dikembangkan lebih lanjut.
