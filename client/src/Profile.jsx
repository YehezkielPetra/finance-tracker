import { useEffect, useState } from 'react';
import { api, CURRENCIES, useApp, useToast, LangButton, ThemeButton } from './lib.jsx';
import { Input, Select } from './Field.jsx';
import HoldButton from './components/HoldButton.jsx';
import { scribble } from './scribble.js';

export default function Profile({ user, onBack, onUpdate, onDeleted }) {
  const { t } = useApp(), notify = useToast();
  const [f, setF] = useState({ name: user.name, email: user.email, currency: user.currency || 'IDR', pw: '' }), [p, setP] = useState({ cur: '', next: '', again: '' });
  const [e1, setE1] = useState(''), [e2, setE2] = useState(''), [dp, setDp] = useState(''), [e3, setE3] = useState(''), [busy, setBusy] = useState(false);
  const emailChanged = f.email.trim().toLowerCase() !== user.email;
  useEffect(() => { document.body.classList.add('dash'); return () => document.body.classList.remove('dash'); }, []);

  const save = async e => {
    e.preventDefault(); if (busy) return; setE1(''); setBusy(true);
    try { const u = await api('/profile', { method: 'PUT', body: { name: f.name, email: f.email, currency: f.currency, current_password: emailChanged ? f.pw : undefined } }); onUpdate(u); setF({ ...f, pw: '' }); notify({ title: t('Profil diperbarui') }); }
    catch (er) { setE1(t(er.message)); } finally { setBusy(false); }
  };
  const savePw = async e => {
    e.preventDefault(); if (busy) return; setE2('');
    if (p.next !== p.again) return setE2(t('Konfirmasi password tidak cocok'));
    setBusy(true);
    try { await api('/profile/password', { method: 'PUT', body: { current_password: p.cur, new_password: p.next } }); setP({ cur: '', next: '', again: '' }); notify({ title: t('Password diubah') }); }
    catch (er) { setE2(t(er.message)); } finally { setBusy(false); }
  };
  const removeAccount = async () => {
    setE3('');
    try { await api('/profile', { method: 'DELETE', body: { password: dp } }); await scribble(async () => { onDeleted(); await new Promise(r => setTimeout(r, 450)); }); }
    catch (er) { setE3(t(er.message)); }
  };
  const set = (o, setO, k) => e => setO({ ...o, [k]: e.target.value });

  return (
    <div className="dash-ui min-h-screen">
      <div className="max-w-xl mx-auto p-5 lg:p-9 space-y-5">
        <header className="flex items-center justify-between"><button className="squash pill" onClick={onBack}>{t('Kembali')}</button><div className="flex gap-2"><LangButton /><ThemeButton /></div></header>
        <div className="flex items-center gap-4 enter">
          <div className="w-16 h-16 rounded-full grid place-items-center text-2xl font-medium shrink-0" style={{ background: 'var(--pin)', color: 'var(--ink)', border: '1px solid var(--pbd2)' }}>{(user.name || '?')[0].toUpperCase()}</div>
          <div className="min-w-0"><h1 className="text-2xl font-medium truncate">{user.name}</h1><p className="muted truncate">{user.email}</p></div>
        </div>
        <form onSubmit={save} className="card enter p-5 space-y-3">
          <p className="lbl">{t('Informasi akun')}</p>
          <Input label={t('Nama')} required maxLength={100} value={f.name} onChange={set(f, setF, 'name')} />
          <Input label="Email" type="email" required autoComplete="email" value={f.email} onChange={set(f, setF, 'email')} />
          <Select label={t('Mata uang')} value={f.currency} onChange={v => setF({ ...f, currency: v })} options={Object.entries(CURRENCIES).map(([value, c]) => ({ value, label: c.label }))} />
          {emailChanged && <><p className="text-sm muted">{t('Masukkan password saat ini untuk mengganti email.')}</p>
            <Input label={t('Password saat ini')} type="password" required autoComplete="current-password" value={f.pw} onChange={set(f, setF, 'pw')} /></>}
          <p className="text-sm exp min-h-[1.25rem]">{e1}</p>
          <button className="squash btn-gold w-full py-3" disabled={busy}>{t('Simpan perubahan')}</button>
        </form>
        <form onSubmit={savePw} className="card enter p-5 space-y-3" style={{ animationDelay: '60ms' }}>
          <p className="lbl">{t('Ubah password')}</p>
          <p className="text-sm muted">{t('Setelah password diganti, perangkat lain akan otomatis keluar.')}</p>
          <Input label={t('Password saat ini')} type="password" required autoComplete="current-password" value={p.cur} onChange={set(p, setP, 'cur')} />
          <Input label={t('Password baru')} type="password" required minLength={8} maxLength={72} autoComplete="new-password" value={p.next} onChange={set(p, setP, 'next')} />
          <Input label={t('Ulangi password baru')} type="password" required minLength={8} maxLength={72} autoComplete="new-password" value={p.again} onChange={set(p, setP, 'again')} />
          <p className="text-sm exp min-h-[1.25rem]">{e2}</p>
          <button className="squash btn-gold w-full py-3" disabled={busy}>{t('Ubah password')}</button>
        </form>
        <section className="card enter p-5 space-y-3" style={{ animationDelay: '120ms', borderColor: 'rgba(229,72,77,.5)' }}>
          <p className="lbl">{t('Zona berbahaya')}</p>
          <p className="font-medium">{t('Hapus akun')}</p>
          <p className="text-sm muted">{t('Menghapus akun akan menghapus semua transaksi, kategori, budget, dan data lain secara permanen.')}</p>
          <Input label={t('Password saat ini')} type="password" autoComplete="current-password" value={dp} onChange={e => setDp(e.target.value)} />
          <p className="text-sm exp min-h-[1.25rem]">{e3}</p>
          <HoldButton disabled={!dp} glow={false} size="lg" radius={10} className="w-full" backgroundColor="var(--pin)" fillColor="var(--neg)" textColor="var(--ink)" fillTextColor="#FFFFFF"
            holdTime={2500} doneLabel={t('Memproses…')} onHold={removeAccount}>{t('Tahan untuk hapus akun')}</HoldButton>
        </section>
      </div>
    </div>
  );
}
