// Pengujian API (node:test, tanpa pustaka tambahan). Memakai database TERPISAH — nama harus berakhiran "_test",
// sehingga data asli Anda tidak pernah tersentuh. Jalankan: npm test
const test = require('node:test'), assert = require('node:assert/strict'), path = require('path'), { execFileSync } = require('child_process');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const DB = process.env.TEST_DATABASE_URL || (process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/finance').replace(/\/[^/?]+(\?.*)?$/, '/finance_test$1');
if (!/^[A-Za-z0-9_]+_test$/.test(new URL(DB).pathname.slice(1))) throw new Error('Database pengujian harus berakhiran _test. Dibatalkan agar data asli aman.');

let server, base, app;
const agent = () => {
  const a = { cookie: '' };
  a.req = async (method, p, body, o = {}) => {
    const r = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', ...(o.csrf === false ? {} : { 'X-Requested-With': 'finance-app' }), ...(a.cookie ? { Cookie: a.cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const tok = r.headers.getSetCookie().map(c => c.split(';')[0]).filter(c => c.startsWith('token=')).pop(); // seperti browser: yang terakhir berlaku
    if (tok) a.cookie = tok === 'token=' ? '' : tok;
    const data = (r.headers.get('content-type') || '').includes('json') ? await r.json() : await r.text();
    return { status: r.status, data, headers: r.headers };
  };
  return a;
};
let A, B, cats;
const cat = n => cats.find(c => c.name === n).id;
const tx = (o) => ({ type: 'expense', amount: 10000, transaction_date: '2026-12-01', ...o });

test.before(async () => {
  process.env.DATABASE_URL = DB; process.env.JWT_SECRET ||= 'test-secret-test-secret'; process.env.AUTH_RATE_LIMIT = '1000';
  const { Pool } = require('pg'); let admin = new Pool({ connectionString: DB });
  try { await admin.query('SELECT 1'); } catch (e) { // database tes belum ada -> dibuat otomatis (hanya yang berakhiran _test)
    if (e.code !== '3D000') throw e;
    await admin.end(); const u = new URL(DB), root = new Pool({ connectionString: Object.assign(u, { pathname: '/postgres' }).toString() });
    await root.query(`CREATE DATABASE "${new URL(DB).pathname.slice(1)}"`); await root.end(); admin = new Pool({ connectionString: DB });
  }
  await admin.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;'); await admin.end();
  execFileSync(process.execPath, [path.join(__dirname, '..', 'db', 'migrate.js')], { env: process.env, stdio: 'pipe' });
  app = require('../server.js'); server = app.listen(0); base = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { if (server) server.close(); if (app) await app.pool.end(); });

test('registrasi, login, logout, dan cookie sesi', async () => {
  A = agent(); B = agent();
  let r = await A.req('POST', '/api/auth/register', { name: 'Ayu', email: 'Ayu@Example.com', password: 'password123' });
  assert.equal(r.status, 201); assert.equal(r.data.email, 'ayu@example.com');
  const sc = r.headers.getSetCookie().join(';');
  assert.ok(sc.includes('token=') && !/max-age|expires/i.test(sc), 'cookie harus cookie sesi (hilang saat browser ditutup)');
  r = await A.req('GET', '/api/auth/me'); assert.equal(r.status, 200); assert.equal(r.data.name, 'Ayu');
  assert.ok(r.headers.getSetCookie().length > 0, 'sesi diperpanjang (sliding) pada tiap request');
  assert.equal((await agent().req('POST', '/api/auth/register', { name: 'X', email: 'ayu@example.com', password: 'password123' })).status, 409);
  assert.equal((await agent().req('POST', '/api/auth/login', { email: 'ayu@example.com', password: 'salahsalah' })).status, 401);
  assert.equal((await agent().req('POST', '/api/auth/register', { name: 'X', email: 'x@example.com', password: 'pendek' })).status, 400);
  const L = agent();
  assert.equal((await L.req('POST', '/api/auth/login', { email: 'AYU@example.com', password: 'password123' })).status, 200);
  await L.req('POST', '/api/auth/logout'); assert.equal((await L.req('GET', '/api/auth/me')).status, 401);
  const R = agent();
  r = await R.req('POST', '/api/auth/login', { email: 'ayu@example.com', password: 'password123', remember: true });
  assert.equal(r.status, 200); assert.equal(r.data.remember, true);
  assert.ok(/max-age=2592000/i.test(r.headers.getSetCookie().join(';')), 'remember me harus memberi cookie 30 hari');
  r = await R.req('GET', '/api/auth/me'); assert.equal(r.data.remember, true);
  assert.ok(/max-age=2592000/i.test(r.headers.getSetCookie().join(';')), 'sliding cookie tetap mempertahankan 30 hari');
  await R.req('POST', '/api/auth/logout'); assert.equal((await R.req('GET', '/api/auth/me')).status, 401);
  assert.equal((await B.req('POST', '/api/auth/register', { name: 'Budi', email: 'budi@example.com', password: 'password123' })).status, 201);
  cats = (await A.req('GET', '/api/categories')).data; assert.ok(cats.length >= 7);
});

test('keamanan: wajib login, CSRF header, header keamanan', async () => {
  assert.equal((await agent().req('GET', '/api/transactions')).status, 401);
  assert.equal((await agent().req('POST', '/api/import', { rows: [] })).status, 401);
  assert.equal((await A.req('POST', '/api/transactions', tx({ category_id: cat('Makan & Minum') }), { csrf: false })).status, 403);
  const r = await A.req('GET', '/api/auth/me');
  assert.ok(r.headers.get('content-security-policy')); assert.equal(r.headers.get('x-powered-by'), null);
});

let idIncome, idExpense;
test('transaksi: CRUD, validasi, filter, ringkasan', async () => {
  const gaji = cat('Gaji'), makan = cat('Makan & Minum');
  let r = await A.req('POST', '/api/transactions', tx({ type: 'income', amount: 5000000, category_id: gaji, note: 'Gaji Desember' })); assert.equal(r.status, 201); idIncome = r.data.id;
  r = await A.req('POST', '/api/transactions', tx({ amount: 150000, category_id: makan, transaction_date: '2026-12-05', note: 'Makan siang' })); assert.equal(r.status, 201); idExpense = r.data.id;
  await A.req('POST', '/api/transactions', tx({ amount: 50000, category_id: makan, transaction_date: '2026-11-20', note: 'November' }));
  for (const bad of [{ amount: 0 }, { amount: -5 }, { type: 'income' }, { transaction_date: 'bukan-tanggal' }, { transaction_date: '2026-02-31' }, { category_id: 999999 }])
    assert.equal((await A.req('POST', '/api/transactions', tx({ category_id: makan, ...bad }))).status, 400, JSON.stringify(bad));
  assert.equal((await A.req('GET', '/api/transactions?type=expense')).data.length, 2);
  assert.equal((await A.req('GET', '/api/transactions?q=siang')).data.length, 1);
  assert.equal((await A.req('GET', '/api/transactions?from=2026-12-01&to=2026-12-31')).data.length, 2);
  r = await A.req('GET', '/api/summary?from=2026-12-01&to=2026-12-31');
  assert.deepEqual([r.data.income, r.data.expense, r.data.balance, r.data.periodBalance], [5000000, 150000, 4800000, 4850000]);
  const nextMonth = await A.req('GET', '/api/summary?from=2027-01-01&to=2027-01-31');
  assert.deepEqual([nextMonth.data.income, nextMonth.data.expense, nextMonth.data.balance, nextMonth.data.periodBalance], [0, 0, 4800000, 0]);
  assert.deepEqual(r.data.byCategory, [{ name: 'Makan & Minum', total: 150000 }]);
  assert.equal((await A.req('GET', '/api/summary?from=2026-02-31&to=2026-12-31')).status, 400);
  r = await A.req('PUT', '/api/transactions/' + idExpense, tx({ amount: 200000, category_id: makan, transaction_date: '2026-12-05', note: 'Makan siang' })); assert.equal(r.status, 200);
  assert.equal((await A.req('GET', '/api/summary?from=2026-12-01&to=2026-12-31')).data.expense, 200000);
  const tmp = (await A.req('POST', '/api/transactions', tx({ category_id: makan }))).data.id;
  assert.equal((await A.req('DELETE', '/api/transactions/' + tmp)).status, 200); assert.equal((await A.req('DELETE', '/api/transactions/' + tmp)).status, 404);
});

test('isolasi data antar pengguna', async () => {
  assert.deepEqual((await B.req('GET', '/api/transactions')).data, []);
  assert.equal((await B.req('DELETE', '/api/transactions/' + idIncome)).status, 404);
  assert.equal((await B.req('PUT', '/api/transactions/' + idIncome, tx({ category_id: cat('Gaji'), type: 'income' }))).status, 404);
  assert.equal((await B.req('GET', '/api/summary?from=2026-12-01&to=2026-12-31')).data.income, 0);
  assert.equal((await A.req('GET', '/api/transactions?from=2026-12-01&to=2026-12-31')).data.length, 2);
});

test('budget: batas, status pada respons transaksi, hapus', async () => {
  const makan = cat('Makan & Minum');
  assert.equal((await A.req('PUT', '/api/budgets', { category_id: makan, amount: 300000 })).status, 200);
  assert.equal((await A.req('PUT', '/api/budgets', { category_id: cat('Gaji'), amount: 1000 })).status, 400, 'kategori pendapatan tidak boleh dibudget');
  let r = await A.req('GET', '/api/budgets?month=2026-12');
  assert.deepEqual(r.data.map(b => [b.name, b.amount, b.spent]), [['Makan & Minum', 300000, 200000]]);
  r = await A.req('POST', '/api/transactions', tx({ amount: 150000, category_id: makan, transaction_date: '2026-12-10' }));
  assert.deepEqual(r.data.budget, { amount: 300000, spent: 350000 }); // dasar peringatan "terlewati" di UI
  assert.equal((await A.req('POST', '/api/transactions', tx({ type: 'income', category_id: cat('Gaji') }))).data.budget, null);
  assert.equal((await A.req('GET', '/api/budgets?month=2026-11')).data[0].spent, 50000);
  assert.equal((await A.req('GET', '/api/budgets?month=salah')).status, 400);
  await A.req('DELETE', '/api/budgets/' + makan); assert.equal((await A.req('GET', '/api/budgets?month=2026-12')).data.length, 0);
});

test('tren bulanan', async () => {
  const r = await A.req('GET', '/api/trend?months=3&end=2026-12');
  assert.deepEqual(r.data.map(x => x.month), ['2026-10', '2026-11', '2026-12']);
  assert.equal(r.data[1].expense, 50000); assert.equal(r.data[2].expense, 350000); assert.equal(r.data[2].income, 5000000 + 10000);
  assert.equal((await A.req('GET', '/api/trend?months=99&end=2026-12')).status, 400);
});

test('ekspor CSV (aman dari formula injection) dan impor CSV', async () => {
  await A.req('POST', '/api/transactions', tx({ category_id: cat('Belanja'), note: '=HYPERLINK("x")', transaction_date: '2026-12-02' }));
  let r = await A.req('GET', '/api/export.csv?from=2026-12-01&to=2026-12-31');
  assert.equal(r.status, 200); assert.ok(r.data.startsWith('date,type,category,amount,note')); assert.ok(r.data.includes('Gaji Desember'));
  const raw = Buffer.from(await (await fetch(base + '/api/export.csv', { headers: { Cookie: A.cookie } })).arrayBuffer());
  assert.deepEqual([...raw.subarray(0, 3)], [0xEF, 0xBB, 0xBF], 'BOM UTF-8 agar Excel membaca karakter dengan benar');
  assert.ok(r.data.includes(`"'=HYPERLINK(""x"")"`), 'rumus harus dinetralkan');
  r = await A.req('POST', '/api/import', { rows: [
    { date: '2026-10-05', type: 'expense', category: 'makan & minum', amount: 25000, note: 'impor 1' },
    { date: '2026-10-06', type: 'income', category: 'Freelance', amount: 750000, note: 'impor 2' },
    { date: '2026-02-31', type: 'expense', category: 'Belanja', amount: 1 }, { date: '2026-10-07', type: 'transfer', category: 'Belanja', amount: 1 },
    { date: '2026-10-07', type: 'expense', category: 'Belanja', amount: -5 }, { date: '2026-10-07', type: 'expense', category: '', amount: 5 } ] });
  assert.deepEqual(r.data, { imported: 2, skipped: 4 });
  assert.ok((await A.req('GET', '/api/categories')).data.some(c => c.name === 'Freelance' && c.type === 'income'), 'kategori baru dibuat otomatis');
  assert.equal((await A.req('GET', '/api/transactions?q=impor&from=2026-10-01&to=2026-10-31')).data.length, 2);
  assert.equal((await A.req('POST', '/api/import', { rows: Array(1001).fill({}) })).status, 400);
  assert.equal((await B.req('GET', '/api/transactions?q=impor')).data.length, 0, 'data impor tidak bocor ke pengguna lain');
});

test('transaksi berulang: jatuh tempo, anti-ganda, akhir bulan, mingguan', async () => {
  const makan = cat('Makan & Minum'), run = today => A.req('POST', '/api/recurring/run', { today });
  const mk = (start_date, frequency, note) => A.req('POST', '/api/recurring', { type: 'expense', amount: 1000, category_id: makan, frequency, start_date, note });
  const dates = async q => (await A.req('GET', `/api/transactions?q=${q}&from=2026-01-01&to=2027-12-31`)).data.map(x => x.transaction_date).sort();
  assert.equal((await mk('2026-09-15', 'monthly', 'rec-a')).status, 201);
  assert.equal((await run('2026-12-14')).data.generated, 3); assert.deepEqual(await dates('rec-a'), ['2026-09-15', '2026-10-15', '2026-11-15']);
  assert.equal((await run('2026-12-14')).data.generated, 0, 'dijalankan dua kali tidak boleh ganda');
  assert.equal((await run('2026-12-15')).data.generated, 1);
  await mk('2026-01-31', 'monthly', 'rec-b'); await run('2026-04-30');
  assert.deepEqual(await dates('rec-b'), ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
  await mk('2026-12-01', 'weekly', 'rec-c'); await run('2026-12-14'); assert.deepEqual(await dates('rec-c'), ['2026-12-01', '2026-12-08']);
  const list = (await A.req('GET', '/api/recurring')).data; assert.equal(list.length, 3);
  assert.equal(list.find(x => x.note === 'rec-c').next_date, '2026-12-15');
  assert.equal((await mk('2026-12-01', 'daily', 'x')).status, 400);
  assert.equal((await B.req('GET', '/api/recurring')).data.length, 0, 'aturan tidak bocor ke pengguna lain');
  await A.req('DELETE', '/api/recurring/' + list[0].id); assert.equal((await A.req('GET', '/api/recurring')).data.length, 2);
});

test('profil: ganti nama, email, mata uang, dan password', async () => {
  let r = await A.req('PUT', '/api/profile', { name: 'Ayu Baru', email: 'ayu@example.com' }); assert.equal(r.status, 200); assert.equal(r.data.name, 'Ayu Baru'); assert.equal(r.data.currency, 'IDR');
  r = await A.req('PUT', '/api/profile', { name: 'Ayu Baru', email: 'ayu@example.com', currency: 'USD' }); assert.equal(r.status, 200); assert.equal(r.data.currency, 'USD');
  assert.equal((await A.req('GET', '/api/auth/me')).data.currency, 'USD');
  r = await A.req('PUT', '/api/profile', { name: 'Ayu Baru', email: 'ayu@example.com', currency: 'VND' }); assert.equal(r.status, 200); assert.equal(r.data.currency, 'VND');
  assert.equal((await A.req('PUT', '/api/profile', { name: 'Ayu Baru', email: 'ayu@example.com', currency: 'EUR' })).status, 400);
  assert.equal((await A.req('PUT', '/api/profile', { name: 'Ayu', email: 'baru@example.com' })).status, 403, 'ganti email wajib password');
  assert.equal((await A.req('PUT', '/api/profile', { name: 'Ayu', email: 'baru@example.com', current_password: 'salahsalah' })).status, 403);
  assert.equal((await A.req('PUT', '/api/profile', { name: 'Ayu', email: 'budi@example.com', current_password: 'password123' })).status, 409);
  r = await A.req('PUT', '/api/profile', { name: 'Ayu', email: 'Ayu.Baru@example.com', current_password: 'password123' }); assert.equal(r.data.email, 'ayu.baru@example.com');
  assert.equal((await A.req('PUT', '/api/profile/password', { current_password: 'salahsalah', new_password: 'passwordBaru1' })).status, 403);
  assert.equal((await A.req('PUT', '/api/profile/password', { current_password: 'password123', new_password: 'pendek' })).status, 400);
  const A2 = agent(); await A2.req('POST', '/api/auth/login', { email: 'ayu.baru@example.com', password: 'password123' }); assert.equal((await A2.req('GET', '/api/auth/me')).status, 200);
  assert.equal((await A.req('PUT', '/api/profile/password', { current_password: 'password123', new_password: 'passwordBaru1' })).status, 200);
  assert.equal((await A2.req('GET', '/api/auth/me')).status, 401, 'perangkat lain harus keluar setelah password diganti');
  assert.equal((await A.req('GET', '/api/auth/me')).status, 200, 'perangkat yang mengganti password tetap masuk');
  assert.equal((await agent().req('POST', '/api/auth/login', { email: 'ayu.baru@example.com', password: 'password123' })).status, 401);
  assert.equal((await agent().req('POST', '/api/auth/login', { email: 'ayu.baru@example.com', password: 'passwordBaru1' })).status, 200);
});

test('hapus akun: wajib password, semua data ikut terhapus', async () => {
  const C = agent(); await C.req('POST', '/api/auth/register', { name: 'Cici', email: 'cici@example.com', password: 'password123' });
  const cc = (await C.req('GET', '/api/categories')).data, makan = cc.find(c => c.name === 'Makan & Minum').id;
  const mine = (await C.req('POST', '/api/categories', { name: 'Hobi', type: 'expense' })).data.id;
  await C.req('POST', '/api/transactions', tx({ category_id: mine, note: 'hobi' })); await C.req('PUT', '/api/budgets', { category_id: mine, amount: 1000 });
  await C.req('POST', '/api/recurring', { type: 'expense', amount: 1000, category_id: mine, frequency: 'monthly', start_date: '2026-12-01' });
  assert.equal((await C.req('DELETE', '/api/profile', { password: 'salahsalah' })).status, 403);
  assert.equal((await C.req('GET', '/api/auth/me')).status, 200, 'password salah tidak menghapus apa pun');
  assert.equal((await C.req('DELETE', '/api/profile', { password: 'password123' })).status, 200);
  assert.equal((await C.req('GET', '/api/auth/me')).status, 401);
  assert.equal((await agent().req('POST', '/api/auth/login', { email: 'cici@example.com', password: 'password123' })).status, 401);
  const n = async q => Number((await app.pool.query(q)).rows[0].n);
  assert.equal(await n("SELECT count(*) n FROM users WHERE email='cici@example.com'"), 0);
  assert.equal(await n("SELECT count(*) n FROM categories WHERE name='Hobi'"), 0);
  assert.equal(await n("SELECT count(*) n FROM transactions WHERE note='hobi'"), 0);
  assert.equal(await n('SELECT count(*) n FROM budgets WHERE amount=1000'), 0);
  assert.equal(await n("SELECT count(*) n FROM recurring WHERE amount=1000 AND next_date >= '2026-12-01' AND type='expense' AND user_id NOT IN (SELECT id FROM users WHERE email LIKE 'ayu%')"), 0);
  assert.ok(await n('SELECT count(*) n FROM categories WHERE user_id IS NULL') >= 7, 'kategori bawaan tetap ada');
  assert.equal((await B.req('GET', '/api/auth/me')).status, 200, 'pengguna lain tidak terpengaruh');
});


test('ID tidak valid tidak menyebabkan 500, pagination, health', async () => {
  for (const id of ['abc', '0', '-1', '99999999999']) {
    assert.equal((await A.req('DELETE', '/api/transactions/' + id)).status, 404, id);
    assert.equal((await A.req('PUT', '/api/transactions/' + id, tx({ category_id: cat('Belanja') }))).status, 404, id);
    assert.equal((await A.req('PUT', '/api/categories/' + id, { name: 'x', type: 'both' })).status, 404, id);
    assert.equal((await A.req('DELETE', '/api/budgets/' + id)).status, 200, id);
    assert.equal((await A.req('DELETE', '/api/recurring/' + id)).status, 200, id);
  }
  assert.equal((await A.req('POST', '/api/transactions', tx({ category_id: 99999999999 }))).status, 400);
  assert.equal((await A.req('GET', '/api/transactions?category_id=abc')).status, 200);
  const all = (await A.req('GET', '/api/transactions?limit=1000')).data, p1 = (await A.req('GET', '/api/transactions?limit=2')).data, p2 = (await A.req('GET', '/api/transactions?limit=2&offset=2')).data;
  assert.equal(p1.length, 2); assert.deepEqual([...p1, ...p2].map(x => x.id), all.slice(0, 4).map(x => x.id));
  assert.ok((await A.req('GET', '/api/transactions')).data.length <= 50);
  assert.equal((await agent().req('GET', '/health')).data.ok, true);
});
