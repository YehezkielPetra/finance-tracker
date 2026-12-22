-- Aplikasi mengakses database langsung lewat koneksi Postgres (bukan Supabase Data API).
-- RLS tanpa policy menutup akses lewat API publik (anon/authenticated) sehingga password_hash dkk tidak terbaca.
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE recurring ENABLE ROW LEVEL SECURITY;
