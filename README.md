# AI ANIME EMPIRE — Starter Foundation

Paket ini adalah fondasi awal perusahaan produksi anime berbasis AI Agent. Sudah termasuk:
- Cloudflare Worker API
- Dashboard CEO dengan login berbasis cookie HMAC
- Cloudflare D1 schema
- Roster 51 agent spesialis
- Pembuatan proyek dan tugas
- Cloudflare Queues consumer dasar
- Telegram webhook dasar (`/start`, `/status`, `/agents`)

## Batasan penting

Ini **belum** merupakan sistem produksi anime otomatis end-to-end. Roster agent dan task management sudah tersedia, tetapi eksekusi tugas oleh model eksternal, generator gambar/video/audio, review aset visual, pembayaran layanan, dan publikasi belum diaktifkan. Setiap provider membutuhkan adapter API, API key, pengujian, dan kemungkinan biaya. Jangan menganggap label provider pada roster berarti koneksi sudah aktif.

## Persyaratan
- Node.js LTS
- Akun Cloudflare
- Wrangler CLI (dipasang lewat `npm install`)
- D1 database, R2 bucket, dan Queue sesuai nama pada `wrangler.toml`

## Instalasi

1. Buat D1 database:
   `npx wrangler d1 create anime-empire-db`
2. Salin `database_id` hasil perintah ke `wrangler.toml`, mengganti `REPLACE_WITH_D1_DATABASE_ID`.
3. Buat R2 bucket:
   `npx wrangler r2 bucket create anime-empire-assets`
4. Buat Queue:
   `npx wrangler queues create anime-empire-tasks`
5. Install:
   `npm install`
6. Terapkan migrasi lokal:
   `npm run db:local`
7. Atur secrets (jangan masukkan ke Git):
   - `npx wrangler secret put CEO_PASSWORD`
   - `npx wrangler secret put SESSION_SECRET` (gunakan nilai acak panjang)
   - `npx wrangler secret put TELEGRAM_BOT_TOKEN` (opsional)
   - `npx wrangler secret put TELEGRAM_CHAT_ID` (opsional, batasi ke chat CEO)
8. Terapkan migrasi remote:
   `npm run db:remote`
9. Jalankan lokal:
   `npm run dev`
10. Deploy:
    `npm run deploy`

Setelah dashboard terbuka, login sebagai CEO lalu tekan **Inisialisasi 51 Agent**.

## Telegram
Setelah Worker dideploy, atur webhook Bot Telegram ke:
`https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://<WORKER-DOMAIN>/telegram&secret_token=<SECRET>`

`<SECRET>` harus sama dengan secret `TELEGRAM_WEBHOOK_SECRET` (huruf, angka, `_`, `-`). Atur lewat `npx wrangler secret put TELEGRAM_WEBHOOK_SECRET`.

Ganti `<TOKEN>` dan `<WORKER-DOMAIN>` dengan nilai milikmu. Endpoint membatasi balasan berdasarkan `TELEGRAM_CHAT_ID`. Jangan membagikan URL/token bot.

## API ringkas
- `GET /api/health` — status publik
- `POST /api/login` — `{ "password": "..." }`
- `POST /api/logout`
- `POST /api/bootstrap` — seed roster
- `GET /api/agents`
- `GET /api/projects`
- `POST /api/projects` — `{ "title": "...", "genre": "...", "description": "..." }`
- `GET /api/tasks`
- `POST /api/tasks` — `{ "title": "...", "description": "...", "agent_id": "writer", "priority": "normal" }`
- `GET /api/overview`

Semua endpoint selain health dan login/logout memerlukan sesi CEO.

## Sebelum produksi
- Tambahkan CSRF protection yang sesuai bila metode autentikasi diperluas.
- Tambahkan audit log dan kebijakan retensi.
- Implementasikan adapter tiap provider berdasarkan dokumentasi API resminya.
- Tambahkan persetujuan CEO sebelum biaya eksternal, penghapusan, dan publikasi.
- Tambahkan validasi output, timeout, retry, idempotency, dan dead-letter queue.
- Jangan menyimpan API key di frontend atau repository.
