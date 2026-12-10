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
- Produksi lama tetap didukung melalui kolom `audio_path` ketika manifest `audio_tracks` tidak ada.

Semua path audio harus berada di folder milik `user_id` produksi dan tetap di bucket privat `instrument-audio`.

## Cara kerja
1. Worker memanggil RPC `claim_next_instrument_production` dengan service-role key.
2. RPC mengunci satu job menggunakan `FOR UPDATE SKIP LOCKED`, lalu memberi lease.
3. Worker mengunduh audio dan video latar dari bucket private.
4. FFmpeg mengulang visual dengan crossfade 2 detik, mengulang audio sampai durasi pilihan 1–6 jam, dan meng-encode MP4.
5. Worker memeriksa durasi hasil, mengunggah MP4 ke bucket `instrument-rendered`, lalu mengubah status produksi menjadi `rendered`.
6. Jika worker mati, lease akan kedaluwarsa sehingga job dapat diambil worker lain. Job yang gagal dicoba maksimal tiga kali.

## Catatan kapasitas
Render 6 jam pada 1080p dapat menghasilkan file sangat besar dan memakan waktu CPU/disk. Pantau ruang disk dan batas Storage project. Untuk produksi berbayar/serius, gunakan volume disk persisten berkapasitas besar dan host yang tidak tidur otomatis.

## Status saat ini
Worker dan antrean database sudah ditulis. Sebelum menjalankan, pasang secret server dan lakukan tes dengan file singkat di environment worker. Upload YouTube dan metadata AI belum termasuk dalam worker ini.
