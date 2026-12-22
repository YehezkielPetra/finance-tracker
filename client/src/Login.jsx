import { useRef, useState } from 'react';
import { api, useApp, LangButton } from './lib.jsx';
import { Input } from './Field.jsx';
import { scribble } from './scribble.js';

export default function Login({ onAuth }) {
  const { t } = useApp(), box = useRef();
  const [reg, setReg] = useState(false), [f, setF] = useState({ name: '', email: '', password: '' }), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const set = k => e => setF({ ...f, [k]: e.target.value });
  const go = async e => {
    e.preventDefault(); if (busy) return; setBusy(true);
    try {
      const u = await api('/auth/' + (reg ? 'register' : 'login'), { method: 'POST', body: f });
      await scribble(async () => { onAuth(u); await new Promise(r => setTimeout(r, 450)); });
    } catch (er) { setErr(t(er.message)); const b = box.current; b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); setBusy(false); }
  };
  return (
    <main><div className="grid lg:grid-cols-2 min-h-screen">
      <div className="fixed top-4 right-4 z-30"><LangButton /></div>
      <section className="scrim hidden lg:flex flex-col justify-between p-14">
        <p className="font-medium">{t('Catatan Keuangan')}</p>
        <div className="space-y-6">
          <h1 className="text-5xl font-medium leading-[1.1]">{t('Pemasukan dan pengeluaran,')}<br />{t('tercatat per bulan')}</h1>
          <p className="muted max-w-sm">{t('Catat transaksi harian, atur budget per kategori, dan biarkan tagihan rutin tercatat otomatis. Data bisa diekspor dan diimpor lewat CSV.')}</p>
        </div>
        <p className="muted text-sm">{t('Rupiah · Budget bulanan · Transaksi berulang')}</p>
      </section>
      <section className="grid place-items-center p-5">
        <form ref={box} onSubmit={go} className="card enter w-full max-w-sm p-7 space-y-3">
          <p className="lg:hidden font-medium">{t('Catatan Keuangan')}</p>
          <h2 className="text-2xl font-medium mb-2">{t(reg ? 'Buat akun' : 'Masuk')}</h2>
          {reg && <Input label={t('Nama')} value={f.name} onChange={set('name')} />}
          <Input label="Email" type="email" value={f.email} onChange={set('email')} />
          <Input label={t('Password (min. 8 karakter)')} type="password" value={f.password} onChange={set('password')} />
          <p className="text-sm exp min-h-[1.25rem]">{err}</p>
          <button className="squash btn-gold w-full py-3" disabled={busy}>{t(reg ? 'Daftar' : 'Masuk')}</button>
          <button type="button" className="text-sm muted w-full" onClick={() => { setReg(!reg); setErr(''); }}>{t(reg ? 'Sudah punya akun? Masuk' : 'Belum punya akun? Daftar')}</button>
        </form>
      </section>
    </div></main>
  );
}
