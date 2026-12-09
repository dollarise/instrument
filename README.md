# Instrument Studio

Aplikasi web untuk memproduksi video musik instrumental berdurasi 1–6 jam dari audio dan video latar milik pengguna, membuat metadata YouTube dengan AI, lalu mengunggah ke satu channel YouTube.

## Keputusan produk
- Satu channel YouTube melalui OAuth.
- Metadata dibuat AI dan dapat diedit sebelum upload.
- Video latar 7–8 menit di-loop dengan transisi crossfade yang tidak memotong durasi audio.
- Render dilakukan oleh worker terpisah, bukan browser atau Cloudflare Pages.
- Setelah upload YouTube terverifikasi, file hasil render dihapus dari storage; metadata dan URL YouTube tetap di Arsip.

## Arsitektur
- **Web:** React + TypeScript + Vite, deploy ke Cloudflare Pages.
- **Backend data/auth/storage:** Supabase.
- **Render worker:** service/container terpisah yang menjalankan FFmpeg dan mengambil job dari antrean.
- **YouTube:** YouTube Data API v3 dengan OAuth 2.0; refresh token disimpan hanya di server dalam bentuk terenkripsi.
- **AI metadata:** server-side provider adapter; API key tidak pernah dikirim ke browser.

## Status
Fondasi frontend sedang dibangun. Pipeline render, OAuth YouTube, dan generator AI belum diaktifkan sampai secrets dan layanan worker dikonfigurasi.

## Menjalankan lokal
1. Salin `.env.example` menjadi `.env.local`.
2. Isi URL Supabase dan publishable key.
3. Jalankan `npm install`, lalu `npm run dev`.

## Environment
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `VITE_API_BASE_URL` (URL backend/worker, saat tersedia)

Jangan pernah menaruh Supabase secret/service-role key, YouTube client secret, refresh token, atau AI API key pada variabel `VITE_*`.
