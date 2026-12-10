# Instrument Studio Render Worker

Worker ini menjalankan FFmpeg di container terpisah. Jangan jalankan render 1–6 jam di Cloudflare Pages atau browser.

## Persyaratan server
- Docker Engine + Docker Compose
- CPU dan RAM memadai untuk encoding video panjang
- Ruang disk sementara minimal sebesar file sumber + hasil render
- Koneksi internet stabil ke Supabase
- FFmpeg tersedia di image worker

## Environment rahasia
Di server/container host, salin `.env.example` menjadi `.env`, lalu isi:
- `SUPABASE_URL`: URL project Supabase
- `SUPABASE_SERVICE_ROLE_KEY`: service-role/secret key Supabase
- `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REFRESH_TOKEN`: kredensial OAuth untuk mengirim hasil render ke Google Drive

`worker/.env` tidak boleh di-commit atau dibagikan. File tersebut sudah masuk daftar `.gitignore`. Jangan pernah menaruh kredensial ini pada frontend atau variabel `VITE_*`.


Opsional:
- `POLL_SECONDS=15`
- `FFMPEG_PRESET=veryfast`
- `FFMPEG_CRF=23`
- `WORKER_TMP_DIR=/var/tmp/instrument`

## Menjalankan
Dari folder `worker`:

```sh
docker compose up -d --build
docker compose logs -f
```

## Audio timeline multi-bagian

Produksi baru dapat menyimpan manifest audio di kolom `productions.metadata`:
- `audio_tracks`: array objek `{ "path": "...", "duration_weight": 1 }` dalam urutan timeline.
- `rain_path`: path opsional untuk lapisan hujan yang diputar sepanjang video.
- Jika tepat enam track diunggah melalui frontend, bobot default Stillora adalah 5:25:30:30:25:5. Jumlah track lain dibagi rata.
- Setiap track pendek diulang menggunakan FFmpeg `acrossfade` internal, lalu tiap bagian disambung dengan crossfade antarbagian.
- Enam bagian memakai rasio 5:25:30:30:25:5. Rasio ini diskalakan mengikuti durasi akhir yang dipilih.
- Suara hujan di-loop sepanjang video dan dicampur terpisah dari musik.
- Video latar diproses menjadi loop visual seamless dengan crossfade 2 detik sebelum dipakai sepanjang video akhir.
- Produksi lama tetap didukung melalui kolom `audio_path` ketika manifest `audio_tracks` tidak ada.

Semua path audio harus berada di folder milik `user_id` produksi dan tetap di bucket privat `instrument-audio`.

## Cara kerja
1. Worker memanggil RPC `claim_next_instrument_production` dengan service-role key.
2. RPC mengunci satu job menggunakan `FOR UPDATE SKIP LOCKED`, lalu memberi lease.
3. Worker mengunduh seluruh bagian musik, suara hujan opsional, dan video latar dari bucket privat.
4. FFmpeg membuat loop visual crossfade, menyusun bagian musik dengan crossfade, mencampur lapisan hujan, lalu meng-encode MP4 1080p.
5. Worker memeriksa durasi hasil dan mengunggah MP4 ke Google Drive melalui OAuth resumable upload.
6. Worker menyimpan ID, nama, MIME type, dan tautan Drive privat pada baris produksi lalu mengubah status menjadi `rendered`.
6. Jika worker mati, lease akan kedaluwarsa sehingga job dapat diambil worker lain. Job yang gagal dicoba maksimal tiga kali.

## Catatan kapasitas
Render 6 jam pada 1080p dapat menghasilkan file sangat besar dan memakan waktu CPU/disk. Pantau ruang disk dan batas Storage project. Untuk produksi berbayar/serius, gunakan volume disk persisten berkapasitas besar dan host yang tidak tidur otomatis.

## Status saat ini
Kode worker dan antrean database tersedia. Sebelum produksi, jalankan worker pada host Docker yang selalu aktif, isi secret pada `.env`, lalu uji render singkat. Upload YouTube dan metadata AI belum termasuk dalam worker ini.
