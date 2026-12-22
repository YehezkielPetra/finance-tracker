# Catatan Keuangan (Personal Finance & Expense Tracker)

## Menjalankan
1. Buat database: `createdb finance`
2. `cp .env.example .env` lalu isi `DATABASE_URL` dan `JWT_SECRET`
3. `npm install`
4. `npm run migrate`   # membuat tabel, indeks, dan kategori bawaan
5. `npm run build:client`  # build frontend React (client/ -> public/)
6. `npm start`         # buka http://localhost:3000

Pengembangan frontend: jalankan `npm start` (API, port 3000) dan `npm run dev:client` (Vite, http://localhost:5173, proxy `/api` ke 3000).

## Struktur
- `server.js` — REST API (Express, validasi zod, bcrypt, JWT cookie httpOnly, query terparameter). Endpoint `/health` untuk health check; set `TRUST_PROXY=1` jika di balik reverse proxy.
- `db/migrations/` — migrasi SQL terversi (dijalankan oleh `db/migrate.js`)
- `client/` — frontend React + Vite + Tailwind (dark/light, EN/ID). Hasil build di `public/` disajikan server; jika belum dibuild, server menjawab 503 dengan petunjuk menjalankan `npm run build:client`.
- `GET /api/transactions` mendukung `limit` (default 50) dan `offset`.

## Pengujian otomatis (tanpa Docker)
Jalankan: `npm test`  — database `finance_test` dibuat otomatis jika belum ada (akun PostgreSQL di `.env` harus boleh membuat database; akun `postgres` boleh).
Tes memakai database terpisah (nama wajib berakhiran `_test`, jika tidak tes dibatalkan) dan membuat ulang skemanya setiap kali dijalankan — data asli tidak tersentuh.
Opsional: set `TEST_DATABASE_URL` di `.env` jika database tes berada di server/akun lain.
