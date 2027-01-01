require('dotenv').config();
const express = require('express'), { Pool, types } = require('pg'), bcrypt = require('bcryptjs'),
  jwt = require('jsonwebtoken'), cookieParser = require('cookie-parser'), { z } = require('zod'), path = require('path');
types.setTypeParser(1082, v => v); // DATE tetap string 'YYYY-MM-DD' (hindari geser zona waktu)
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: Number(process.env.PG_POOL_MAX) || 5, ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined });
const SECRET = process.env.JWT_SECRET;
if (!SECRET) throw new Error('JWT_SECRET belum diset');
const helmet = require('helmet'), rateLimit = require('express-rate-limit');
const DUMMY = bcrypt.hashSync('dummy-password', 12); // samakan waktu respons login (cegah user enumeration)
const fs = require('fs'), DIST = path.join(__dirname, 'public'), USE_DIST = fs.existsSync(DIST);
const app = express();
app.disable('x-powered-by');
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY); // di balik Nginx/Cloudflare/PaaS: set TRUST_PROXY=1 agar rate limit membaca IP asli
app.get('/health', (req, res) => pool.query('SELECT 1').then(() => res.json({ ok: true }), () => res.status(503).json({ ok: false })));
app.use(helmet({ contentSecurityPolicy: { directives: {
  defaultSrc: ["'self'"], scriptSrc: ["'self'"],
  styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", 'data:'], connectSrc: ["'self'"],
  objectSrc: ["'none'"], frameAncestors: ["'none'"], baseUri: ["'self'"], formAction: ["'self'"], upgradeInsecureRequests: null } } }));
app.use(express.json({ limit: '700kb' })); app.use(cookieParser());
// CSRF: request pengubah data wajib membawa header kustom (tidak bisa dikirim lintas-situs tanpa CORS preflight)
app.use('/api', (req, res, next) => (req.method === 'GET' || req.get('x-requested-with') === 'finance-app') ? next() : res.status(403).json({ error: 'Permintaan ditolak' }));
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: Number(process.env.AUTH_RATE_LIMIT) || 10, skipSuccessfulRequests: true, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.' } });
app.use('/api/auth/login', authLimiter); app.use('/api/auth/register', authLimiter); app.use('/api/profile', authLimiter);
if (USE_DIST) app.use(express.static(DIST, {
  etag: false, lastModified: false,
  setHeaders: (res, p) => res.setHeader('Cache-Control', p.endsWith('.html') ? 'no-store' : 'public, max-age=31536000, immutable')
}));
else app.get(/^\/(?!api\/).*/, (req, res) => res.status(503).type('text/plain').send('Frontend belum dibuild. Jalankan: npm run build:client'));

const wrap = fn => (req, res, next) => fn(req, res).catch(next);
const parse = (schema, data) => {
  const r = schema.safeParse(data);
  if (!r.success) throw Object.assign(new Error(r.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ')), { status: 400 });
  return r.data;
};
const auth = async (req, res, next) => { // token memuat versi sesi: ganti password menaikkan versi -> semua sesi lain langsung tidak berlaku
  let p;
  try { p = jwt.verify(req.cookies.token, SECRET); const { rows } = await pool.query('SELECT token_version FROM users WHERE id=$1', [p.uid]); if (!rows[0] || rows[0].token_version !== (p.v || 0)) p = null; } catch { p = null; }
  if (!p) return res.status(401).json({ error: 'Belum login' });
  req.uid = p.uid; req.rem = Boolean(p.rem); login(res, p.uid, p.v || 0, req.rem); next();
};
const COOKIE = { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production' };
const REMEMBER_MS = 30 * 24 * 60 * 60 * 1000;
const login = (res, uid, v = 0, rem = false) => res.cookie('token',
  jwt.sign(rem ? { uid, v, rem: true } : { uid, v }, SECRET, { expiresIn: rem ? '30d' : '30m' }),
  rem ? { ...COOKIE, maxAge: REMEMBER_MS } : COOKIE);
const INT_MAX = 2147483647; // batas tipe INT PostgreSQL
const pid = v => { const n = Number(v); if (!Number.isInteger(n) || n < 1 || n > INT_MAX) throw Object.assign(new Error('ID tidak valid'), { status: 404 }); return n; };
const idField = z.coerce.number().int().min(1).max(INT_MAX);

const validDate = s => { try { return /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s; } catch { return false; } };
const date = z.string().refine(validDate);
const credSchema = z.object({ email: z.string().email().max(255).transform(s => s.toLowerCase()), password: z.string().min(8).max(72), remember: z.boolean().optional().default(false) });

// ---- Auth ----
app.post('/api/auth/register', wrap(async (req, res) => {
  const { name, ...c } = parse(credSchema.extend({ name: z.string().min(1).max(100) }), req.body);
  try {
    const { rows } = await pool.query('INSERT INTO users(name,email,password_hash) VALUES($1,$2,$3) RETURNING id,name,email,currency',
      [name, c.email, await bcrypt.hash(c.password, 12)]);
    login(res, rows[0].id, 0, c.remember); res.status(201).json({ ...rows[0], remember: c.remember });
  } catch (e) { if (e.code === '23505') throw Object.assign(new Error('Email sudah terdaftar'), { status: 409 }); throw e; }
}));
app.post('/api/auth/login', wrap(async (req, res) => {
  const c = parse(credSchema, req.body);
  const { rows } = await pool.query('SELECT * FROM users WHERE email=$1', [c.email]);
  if (!(await bcrypt.compare(c.password, rows[0] ? rows[0].password_hash : DUMMY)) || !rows[0])
    throw Object.assign(new Error('Email atau password salah'), { status: 401 });
  login(res, rows[0].id, rows[0].token_version, c.remember); res.json({ id: rows[0].id, name: rows[0].name, email: rows[0].email, currency: rows[0].currency, remember: c.remember });
}));
app.post('/api/auth/logout', (req, res) => res.clearCookie('token', COOKIE).json({ ok: true }));
app.get('/api/auth/me', auth, wrap(async (req, res) => {
  const { rows } = await pool.query('SELECT id,name,email,currency FROM users WHERE id=$1', [req.uid]);
  rows[0] ? res.json({ ...rows[0], remember: req.rem }) : res.status(401).json({ error: 'Belum login' });
}));

// ---- Kategori ----
const catSchema = z.object({ name: z.string().trim().min(1).max(60), type: z.enum(['income', 'expense', 'both']) });
app.get('/api/categories', auth, wrap(async (req, res) => {
  res.json((await pool.query('SELECT id,name,type,(user_id IS NULL) AS builtin FROM categories WHERE user_id IS NULL OR user_id=$1 ORDER BY user_id NULLS FIRST,id', [req.uid])).rows);
}));
app.post('/api/categories', auth, wrap(async (req, res) => {
  const d = parse(catSchema, req.body);
  res.status(201).json((await pool.query('INSERT INTO categories(user_id,name,type) VALUES($1,$2,$3) RETURNING id,name,type', [req.uid, d.name, d.type])).rows[0]);
}));
app.put('/api/categories/:id', auth, wrap(async (req, res) => {
  const d = parse(catSchema, req.body);
  const { rows } = await pool.query('UPDATE categories SET name=$1,type=$2 WHERE id=$3 AND user_id=$4 RETURNING id,name,type', [d.name, d.type, pid(req.params.id), req.uid]);
  rows[0] ? res.json(rows[0]) : res.status(404).json({ error: 'Kategori tidak ditemukan / bawaan tidak bisa diubah' });
}));

// ---- Transaksi ----
const txSchema = z.object({
  type: z.enum(['income', 'expense']),
  amount: z.coerce.number().positive().max(1e13),
  category_id: idField,
  transaction_date: date,
  note: z.string().max(500).optional().nullable(),
});
const checkCat = async (uid, d) => {
  const { rows } = await pool.query("SELECT 1 FROM categories WHERE id=$1 AND (user_id IS NULL OR user_id=$2) AND type IN ($3::cat_type,'both')", [d.category_id, uid, d.type]);
  if (!rows.length) throw Object.assign(new Error('Kategori tidak valid untuk tipe ini'), { status: 400 });
};
const TX_SELECT = 'SELECT t.id,t.type,t.amount,t.transaction_date,t.note,t.category_id,c.name AS category_name FROM transactions t JOIN categories c ON c.id=t.category_id';

app.get('/api/transactions', auth, wrap(async (req, res) => {
  const q = req.query, w = ['t.user_id=$1'], p = [req.uid];
  const add = (sql, v) => { p.push(v); w.push(sql.replace('?', '$' + p.length)); };
  if (q.type === 'income' || q.type === 'expense') add('t.type=?', q.type);
  if (q.category_id && idField.safeParse(q.category_id).success) add('t.category_id=?', Number(q.category_id));
  if (q.from && date.safeParse(q.from).success) add('t.transaction_date>=?', q.from);
  if (q.to && date.safeParse(q.to).success) add('t.transaction_date<=?', q.to);
  if (q.q) add("t.note ILIKE '%'||?||'%'", String(q.q).slice(0, 100));
  const lim = Math.min(1001, Math.max(1, parseInt(q.limit) || 50)), off = Math.max(0, parseInt(q.offset) || 0); // pagination: default 50, maks 1001 (klien meminta limit+1 untuk mendeteksi "masih ada")
  p.push(lim, off);
  res.json((await pool.query(`${TX_SELECT} WHERE ${w.join(' AND ')} ORDER BY t.transaction_date DESC,t.id DESC LIMIT $${p.length - 1} OFFSET $${p.length}`, p)).rows);
}));
app.post('/api/transactions', auth, wrap(async (req, res) => {
  const d = parse(txSchema, req.body); await checkCat(req.uid, d);
  const { rows } = await pool.query('INSERT INTO transactions(user_id,category_id,type,amount,transaction_date,note) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',
    [req.uid, d.category_id, d.type, d.amount, d.transaction_date, d.note || null]);
  const row = (await pool.query(`${TX_SELECT} WHERE t.id=$1`, [rows[0].id])).rows[0];
  res.status(201).json({ ...row, budget: await budgetOf(req.uid, row) });
}));
app.put('/api/transactions/:id', auth, wrap(async (req, res) => {
  const d = parse(txSchema, req.body); await checkCat(req.uid, d);
  const { rowCount } = await pool.query('UPDATE transactions SET category_id=$1,type=$2,amount=$3,transaction_date=$4,note=$5,updated_at=now() WHERE id=$6 AND user_id=$7',
    [d.category_id, d.type, d.amount, d.transaction_date, d.note || null, pid(req.params.id), req.uid]);
  if (!rowCount) return res.status(404).json({ error: 'Transaksi tidak ditemukan' });
  const row = (await pool.query(`${TX_SELECT} WHERE t.id=$1`, [pid(req.params.id)])).rows[0];
  res.json({ ...row, budget: await budgetOf(req.uid, row) });
}));
app.delete('/api/transactions/:id', auth, wrap(async (req, res) => {
  const { rowCount } = await pool.query('DELETE FROM transactions WHERE id=$1 AND user_id=$2', [pid(req.params.id), req.uid]);
  rowCount ? res.json({ ok: true }) : res.status(404).json({ error: 'Transaksi tidak ditemukan' });
}));

// ---- Ringkasan ----
app.get('/api/summary', auth, wrap(async (req, res) => {
  const { from, to } = parse(z.object({ from: date, to: date }), req.query);
  const t = await pool.query(`SELECT
    COALESCE(SUM(amount) FILTER (WHERE type='income' AND transaction_date >= $2),0) AS income,
    COALESCE(SUM(amount) FILTER (WHERE type='expense' AND transaction_date >= $2),0) AS expense,
    COALESCE(SUM(CASE WHEN type='income' THEN amount ELSE -amount END),0) AS balance
    FROM transactions WHERE user_id=$1 AND transaction_date <= $3`, [req.uid, from, to]);
  const b = await pool.query(`SELECT c.name, SUM(t.amount) AS total FROM transactions t JOIN categories c ON c.id=t.category_id
    WHERE t.user_id=$1 AND t.type='expense' AND t.transaction_date BETWEEN $2 AND $3 GROUP BY c.name ORDER BY total DESC`, [req.uid, from, to]);
  const income = Number(t.rows[0].income), expense = Number(t.rows[0].expense), balance = Number(t.rows[0].balance);
  res.json({ income, expense, balance, periodBalance: income - expense, byCategory: b.rows.map(r => ({ name: r.name, total: Number(r.total) })) });
}));

// ---- Profil ----
app.put('/api/profile', auth, wrap(async (req, res) => {
  const d = parse(z.object({ name: z.string().trim().min(1).max(100), email: z.string().email().max(255).transform(s => s.toLowerCase()), currency: z.enum(['IDR', 'USD', 'VND']).optional(), current_password: z.string().max(72).optional() }), req.body);
  const u = (await pool.query('SELECT * FROM users WHERE id=$1', [req.uid])).rows[0];
  if (d.email !== u.email && !(d.current_password && await bcrypt.compare(d.current_password, u.password_hash)))
    throw Object.assign(new Error('Password saat ini salah'), { status: 403 });
  try { res.json({ ...(await pool.query('UPDATE users SET name=$1,email=$2,currency=$3 WHERE id=$4 RETURNING id,name,email,currency', [d.name, d.email, d.currency || u.currency, req.uid])).rows[0], remember: req.rem }); }
  catch (e) { if (e.code === '23505') throw Object.assign(new Error('Email sudah terdaftar'), { status: 409 }); throw e; }
}));
app.delete('/api/profile', auth, wrap(async (req, res) => {
  const { password } = parse(z.object({ password: z.string().max(72) }), req.body);
  const u = (await pool.query('SELECT * FROM users WHERE id=$1', [req.uid])).rows[0];
  if (!(await bcrypt.compare(password, u.password_hash))) throw Object.assign(new Error('Password saat ini salah'), { status: 403 });
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    for (const q of ['DELETE FROM transactions WHERE user_id=$1', 'DELETE FROM recurring WHERE user_id=$1', 'DELETE FROM budgets WHERE user_id=$1', 'DELETE FROM categories WHERE user_id=$1', 'DELETE FROM users WHERE id=$1']) await c.query(q, [req.uid]);
    await c.query('COMMIT');
  } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
  res.clearCookie('token', COOKIE).json({ ok: true });
}));
app.put('/api/profile/password', auth, wrap(async (req, res) => {
  const d = parse(z.object({ current_password: z.string().max(72), new_password: z.string().min(8).max(72) }), req.body);
  const u = (await pool.query('SELECT * FROM users WHERE id=$1', [req.uid])).rows[0];
  if (!(await bcrypt.compare(d.current_password, u.password_hash))) throw Object.assign(new Error('Password saat ini salah'), { status: 403 });
  const v = (await pool.query('UPDATE users SET password_hash=$1, token_version=token_version+1 WHERE id=$2 RETURNING token_version', [await bcrypt.hash(d.new_password, 12), req.uid])).rows[0].token_version;
  res.removeHeader('Set-Cookie'); login(res, req.uid, v, req.rem); // satu cookie saja; perangkat ini tetap masuk, perangkat lain otomatis keluar
  res.json({ ok: true });
}));

// ---- Budget per kategori (batas bulanan) ----
const monthRe = /^\d{4}-(0[1-9]|1[0-2])$/;
app.get('/api/budgets', auth, wrap(async (req, res) => {
  const { month } = parse(z.object({ month: z.string().regex(monthRe) }), req.query);
  const { rows } = await pool.query(`SELECT b.category_id, c.name, b.amount,
    COALESCE((SELECT SUM(t.amount) FROM transactions t WHERE t.user_id=b.user_id AND t.category_id=b.category_id AND t.type='expense'
      AND t.transaction_date >= to_date($2,'YYYY-MM') AND t.transaction_date < to_date($2,'YYYY-MM') + interval '1 month'),0) AS spent
    FROM budgets b JOIN categories c ON c.id=b.category_id WHERE b.user_id=$1 ORDER BY c.name`, [req.uid, month]);
  res.json(rows.map(r => ({ category_id: r.category_id, name: r.name, amount: Number(r.amount), spent: Number(r.spent) })));
}));
app.put('/api/budgets', auth, wrap(async (req, res) => {
  const d = parse(z.object({ category_id: idField, amount: z.coerce.number().positive().max(1e13) }), req.body);
  const ok = await pool.query("SELECT 1 FROM categories WHERE id=$1 AND (user_id IS NULL OR user_id=$2) AND type IN ('expense','both')", [d.category_id, req.uid]);
  if (!ok.rowCount) throw Object.assign(new Error('Kategori tidak valid untuk tipe ini'), { status: 400 });
  await pool.query('INSERT INTO budgets(user_id,category_id,amount) VALUES($1,$2,$3) ON CONFLICT (user_id,category_id) DO UPDATE SET amount=EXCLUDED.amount', [req.uid, d.category_id, d.amount]);
  res.json({ ok: true });
}));
app.delete('/api/budgets/:categoryId', auth, wrap(async (req, res) => {
  await pool.query('DELETE FROM budgets WHERE user_id=$1 AND category_id=$2', [req.uid, idField.safeParse(req.params.categoryId).success ? Number(req.params.categoryId) : 0]);
  res.json({ ok: true });
}));

// ---- Tren bulanan ----
app.get('/api/trend', auth, wrap(async (req, res) => {
  const q = parse(z.object({ months: z.coerce.number().int().min(3).max(12).default(6), end: z.string().regex(monthRe) }), req.query);
  const { rows } = await pool.query(`SELECT to_char(m,'YYYY-MM') AS month,
      COALESCE(SUM(t.amount) FILTER (WHERE t.type='income'),0) AS income, COALESCE(SUM(t.amount) FILTER (WHERE t.type='expense'),0) AS expense
    FROM generate_series(to_date($3,'YYYY-MM') - (($2::int - 1) * interval '1 month'), to_date($3,'YYYY-MM'), interval '1 month') AS m
    LEFT JOIN transactions t ON t.user_id=$1 AND t.transaction_date >= m AND t.transaction_date < m + interval '1 month'
    GROUP BY m ORDER BY m`, [req.uid, q.months, q.end]);
  res.json(rows.map(r => ({ month: r.month, income: Number(r.income), expense: Number(r.expense) })));
}));

// ---- Status budget kategori pada bulan transaksi (untuk peringatan di UI) ----
const budgetOf = async (uid, tx) => {
  if (tx.type !== 'expense') return null;
  const { rows } = await pool.query(`SELECT b.amount, COALESCE((SELECT SUM(t.amount) FROM transactions t WHERE t.user_id=$1 AND t.category_id=$2 AND t.type='expense'
      AND t.transaction_date >= to_date($3,'YYYY-MM') AND t.transaction_date < to_date($3,'YYYY-MM') + interval '1 month'),0) AS spent
    FROM budgets b WHERE b.user_id=$1 AND b.category_id=$2`, [uid, tx.category_id, tx.transaction_date.slice(0, 7)]);
  return rows[0] ? { amount: Number(rows[0].amount), spent: Number(rows[0].spent) } : null;
};

// ---- Ekspor / impor CSV ----
app.get('/api/export.csv', auth, wrap(async (req, res) => {
  const q = req.query, w = ['t.user_id=$1'], p = [req.uid];
  if (q.from && validDate(q.from)) { p.push(q.from); w.push('t.transaction_date>=$' + p.length); }
  if (q.to && validDate(q.to)) { p.push(q.to); w.push('t.transaction_date<=$' + p.length); }
  const { rows } = await pool.query(`${TX_SELECT} WHERE ${w.join(' AND ')} ORDER BY t.transaction_date, t.id`, p);
  const cell = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }; // cegah formula injection di Excel
  const lines = ['date,type,category,amount,note', ...rows.map(r => [r.transaction_date, r.type, r.category_name, r.amount, r.note].map(cell).join(','))];
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="transactions.csv"' }).send('\uFEFF' + lines.join('\r\n'));
}));
const importRow = z.object({ date: z.string().refine(validDate), type: z.enum(['income', 'expense']), category: z.string().trim().min(1).max(60), amount: z.coerce.number().positive().max(1e13), note: z.string().max(500).optional().nullable() });
app.post('/api/import', auth, wrap(async (req, res) => {
  const { rows } = parse(z.object({ rows: z.array(z.any()).min(1).max(1000) }), req.body);
  const c = await pool.connect(); let ok = 0, bad = 0;
  try {
    await c.query('BEGIN');
    const cats = (await c.query('SELECT id, lower(name) AS n, type FROM categories WHERE user_id IS NULL OR user_id=$1', [req.uid])).rows;
    for (const raw of rows) {
      const r = importRow.safeParse(raw); if (!r.success) { bad++; continue; }
      const d = r.data; let cat = cats.find(x => x.n === d.category.toLowerCase() && (x.type === 'both' || x.type === d.type));
      if (!cat) { cat = (await c.query('INSERT INTO categories(user_id,name,type) VALUES($1,$2,$3) RETURNING id, lower(name) AS n, type', [req.uid, d.category, d.type])).rows[0]; cats.push(cat); }
      await c.query('INSERT INTO transactions(user_id,category_id,type,amount,transaction_date,note) VALUES($1,$2,$3,$4,$5,$6)', [req.uid, cat.id, d.type, d.amount, d.date, d.note || null]);
      ok++;
    }
    await c.query('COMMIT');
  } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
  res.json({ imported: ok, skipped: bad });
}));

// ---- Transaksi berulang ----
const pad2 = n => String(n).padStart(2, '0');
const addMonth = (iso, day) => { const [y, m] = iso.split('-').map(Number), ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1; return `${ny}-${pad2(nm)}-${pad2(Math.min(day, new Date(Date.UTC(ny, nm, 0)).getUTCDate()))}`; };
const addWeek = iso => new Date(Date.parse(iso + 'T00:00:00Z') + 7 * 864e5).toISOString().slice(0, 10);
const recSchema = z.object({ type: z.enum(['income', 'expense']), amount: z.coerce.number().positive().max(1e13), category_id: idField, frequency: z.enum(['monthly', 'weekly']), start_date: z.string().refine(validDate), note: z.string().max(500).optional().nullable() });
app.get('/api/recurring', auth, wrap(async (req, res) => {
  res.json((await pool.query(`SELECT r.id,r.type,r.amount,r.frequency,r.next_date,r.note,c.name AS category_name FROM recurring r JOIN categories c ON c.id=r.category_id WHERE r.user_id=$1 ORDER BY r.next_date,r.id`, [req.uid])).rows);
}));
app.post('/api/recurring', auth, wrap(async (req, res) => {
  const d = parse(recSchema, req.body); await checkCat(req.uid, d);
  await pool.query('INSERT INTO recurring(user_id,category_id,type,amount,note,frequency,day,next_date) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
    [req.uid, d.category_id, d.type, d.amount, d.note || null, d.frequency, Number(d.start_date.slice(8, 10)), d.start_date]);
  res.status(201).json({ ok: true });
}));
app.delete('/api/recurring/:id', auth, wrap(async (req, res) => {
  await pool.query('DELETE FROM recurring WHERE id=$1 AND user_id=$2', [idField.safeParse(req.params.id).success ? Number(req.params.id) : 0, req.uid]); res.json({ ok: true });
}));
// Dicatat saat pengguna membuka aplikasi: tanggal "hari ini" dikirim klien (zona waktu lokal). FOR UPDATE mencegah ganda jika dua tab membuka bersamaan.
app.post('/api/recurring/run', auth, wrap(async (req, res) => {
  const { today } = parse(z.object({ today: z.string().refine(validDate) }), req.body);
  const c = await pool.connect(); let n = 0;
  try {
    await c.query('BEGIN');
    for (const r of (await c.query('SELECT * FROM recurring WHERE user_id=$1 AND next_date <= $2 FOR UPDATE', [req.uid, today])).rows) {
      let d = r.next_date, k = 0;
      while (d <= today && k++ < 36) {
        await c.query('INSERT INTO transactions(user_id,category_id,type,amount,transaction_date,note) VALUES($1,$2,$3,$4,$5,$6)', [req.uid, r.category_id, r.type, r.amount, d, r.note]);
        n++; d = r.frequency === 'weekly' ? addWeek(d) : addMonth(d, r.day);
      }
      await c.query('UPDATE recurring SET next_date=$1 WHERE id=$2', [d, r.id]);
    }
    await c.query('COMMIT');
  } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
  res.json({ generated: n });
}));

app.use((err, req, res, next) => {
  if (!err.status) console.error(err);
  res.status(err.status || 500).json({ error: err.status ? err.message : 'Terjadi kesalahan server' });
});
if (require.main === module) {
  const srv = app.listen(process.env.PORT || 3000, () => console.log('http://localhost:' + (process.env.PORT || 3000)));
  const stop = () => srv.close(() => pool.end().then(() => process.exit(0), () => process.exit(1))); // graceful shutdown
  process.on('SIGTERM', stop); process.on('SIGINT', stop);
}
module.exports = app; app.pool = pool; // diekspor untuk pengujian
