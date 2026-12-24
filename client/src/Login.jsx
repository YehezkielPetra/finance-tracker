import { useEffect, useRef, useState } from 'react';
import { api, useApp, LangButton } from './lib.jsx';
import { Input } from './Field.jsx';
import { scribble } from './scribble.js';
import Lightfall from './components/Lightfall.jsx';

export default function Login({ onAuth }) {
  const { t, dark } = useApp(), box = useRef();
  const [reg, setReg] = useState(false), [f, setF] = useState({ name: '', email: '', password: '', confirm: '' }), [rem, setRem] = useState(true), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { // halaman login selalu tampil dalam mode gelap
    document.documentElement.classList.add('dark');
    return () => document.documentElement.classList.toggle('dark', dark);
  }, [dark]);
  const set = k => e => setF({ ...f, [k]: e.target.value });
  const shake = () => { const b = box.current; b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); };
  const go = async e => {
    e.preventDefault(); if (busy) return; setErr('');
    if (reg && f.password !== f.confirm) { setErr(t('Konfirmasi password tidak cocok')); shake(); return; }
    setBusy(true);
    try {
      const u = await api('/auth/' + (reg ? 'register' : 'login'), { method: 'POST', body: reg ? { name: f.name, email: f.email, password: f.password, remember: rem } : { email: f.email, password: f.password, remember: rem } });
      await scribble(async () => { onAuth(u); await new Promise(r => setTimeout(r, 450)); });
    } catch (er) { setErr(t(er.message)); shake(); setBusy(false); }
  };
  return (
    <main className="relative">
      <div className="fixed inset-0" aria-hidden="true">
        <Lightfall colors={['#c9a55c', '#ecd9a6', '#ffffff']} backgroundColor="#c9a55c" backgroundGlow={0.14} speed={0.25} streakCount={3} streakWidth={0.8} twinkle={0.4} headGlow={0.6} bloom={0.4} />
      </div>
      <div className="relative grid lg:grid-cols-2 min-h-screen">
      <div className="fixed top-4 right-4 z-30"><LangButton /></div>
      <section className="hidden lg:flex flex-col justify-between p-14" style={{ background: 'linear-gradient(to right, color-mix(in srgb, var(--bg) 88%, transparent), transparent 85%)' }}>
        <p className="font-medium">{t('Catatan Keuangan')}</p>
        <div className="space-y-6">
          <h1 className="text-5xl font-medium leading-[1.1]">{t('Pemasukan dan pengeluaran,')}<br />{t('tercatat per bulan')}</h1>
          <p className="max-w-sm" style={{ color: 'var(--ink2)' }}>{t('Catat transaksi harian, atur budget per kategori, dan biarkan tagihan rutin tercatat otomatis. Data bisa diekspor dan diimpor lewat CSV.')}</p>
        </div>
        <p className="muted text-sm">{t('Rupiah · Budget bulanan · Transaksi berulang')}</p>
      </section>
      <section className="grid place-items-center p-5">
        <form ref={box} onSubmit={go} className="card enter w-full max-w-sm p-7 space-y-3">
          <p className="lg:hidden font-medium">{t('Catatan Keuangan')}</p>
          <h2 className="text-2xl font-medium mb-2">{t(reg ? 'Buat akun' : 'Masuk')}</h2>
          {reg && <Input label={t('Nama')} value={f.name} onChange={set('name')} />}
          <Input label="Email" type="email" value={f.email} onChange={set('email')} />
          <Input label={t(reg ? 'Password (min. 8 karakter)' : 'Password')} type="password" autoComplete={reg ? 'new-password' : 'current-password'} value={f.password} onChange={set('password')} />
          {reg && <Input label={t('Konfirmasi password')} type="password" autoComplete="new-password" value={f.confirm} onChange={set('confirm')} />}
          <label className="chk flex items-center gap-2.5 pt-1 text-sm muted cursor-pointer select-none">
            <input type="checkbox" checked={rem} onChange={e => setRem(e.target.checked)} className="sr-only" />
            <span className="chk__box" aria-hidden="true">
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M2.2 6.2 4.8 8.8 9.8 3.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </span>
            <span>{t('Ingat saya')}</span>
          </label>
          <p className="text-sm neg min-h-[1.25rem]">{err}</p>
          <button className="squash btn-gold w-full py-3" disabled={busy}>{t(reg ? 'Daftar' : 'Masuk')}</button>
          <button type="button" className="text-sm muted w-full" onClick={() => { setReg(!reg); setF(x => ({ ...x, confirm: '' })); setErr(''); }}>{t(reg ? 'Sudah punya akun? Masuk' : 'Belum punya akun? Daftar')}</button>
        </form>
      </section>
    </div></main>
  );
}
