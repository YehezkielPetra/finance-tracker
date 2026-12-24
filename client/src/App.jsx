import { useCallback, useEffect, useRef, useState } from 'react';
import { api, AppProvider, ToastCtx, useApp, useToast } from './lib.jsx';
import SwipeToast from './components/SwipeToast.jsx';
import Login from './Login.jsx';
import Dashboard from './Dashboard.jsx';
import Profile from './Profile.jsx';

const IDLE = 15 * 60e3, WARN = 60e3; // keluar otomatis setelah 15 menit tanpa aktivitas (peringatan 1 menit sebelumnya)

function ToastProvider({ children }) {
  const [list, setList] = useState([]);
  const notify = useCallback(o => setList(l => [...l.slice(-2), { id: Math.random(), ...o }]), []);
  return (
    <ToastCtx.Provider value={notify}>
      {children}
      <div id="toasts">
        {list.map(x => <SwipeToast key={x.id} inline background="var(--pin)" color="var(--ink)" fuseColor={x.fuseColor || 'var(--acc)'} radius={12}
          title={x.title} description={x.description} actionLabel={x.actionLabel} onAction={x.onAction} duration={x.duration} onClose={() => setList(l => l.filter(y => y.id !== x.id))} />)}
      </div>
    </ToastCtx.Provider>
  );
}

function Root() {
  const { t, setCurrency } = useApp(), notify = useToast(), latest = useRef({}), busy = useRef(false);
  latest.current = { t, notify };
  const [user, setUser] = useState(undefined), [view, setView] = useState('dash');

  const expire = useCallback(async () => {
    if (busy.current) return; busy.current = true;
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    setUser(null); setView('dash');
    const { t, notify } = latest.current; notify({ title: t('Sesi berakhir'), description: t('Silakan masuk kembali.') });
  }, []);

  // Saat web dibuka: sesi "Ingat saya" (30 hari) langsung aktif. Sesi biasa wajib login ulang jika semua tab sebelumnya sudah ditutup.
  useEffect(() => {
    const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('fin-app') : null; let pong = false;
    if (bc) bc.onmessage = e => { if (e.data === 'ping') bc.postMessage('pong'); else pong = true; };
    (async () => {
      const me = await api('/auth/me').catch(() => null);
      if (!me) return setUser(null);
      if (me.remember) return setUser(me);
      const nav = performance.getEntriesByType('navigation')[0]?.type;
      let alive = nav === 'reload' || nav === 'back_forward';
      if (!alive && bc) { bc.postMessage('ping'); await new Promise(r => setTimeout(r, 300)); alive = pong; }
      if (alive) setUser(me);
      else { await api('/auth/logout', { method: 'POST' }).catch(() => {}); setUser(null); }
    })();
    return () => bc && bc.close();
  }, []);

  useEffect(() => { if (user) { busy.current = false; if (user.currency) setCurrency(user.currency); } }, [user, setCurrency]);
  useEffect(() => { const h = () => user && expire(); addEventListener('session-expired', h); return () => removeEventListener('session-expired', h); }, [user, expire]);

  // Tidak aktif: peringatan 1 menit sebelumnya, lalu keluar otomatis (hanya untuk sesi biasa tanpa "Ingat saya").
  useEffect(() => {
    if (!user || user.remember) return undefined;
    let last = Date.now(), warned = false, ping = Date.now();
    const bump = () => { last = Date.now(); warned = false; };
    const ev = ['pointerdown', 'keydown', 'scroll', 'touchstart', 'mousemove'];
    ev.forEach(e => addEventListener(e, bump, { passive: true }));
    const id = setInterval(() => {
      const idle = Date.now() - last;
      if (idle > IDLE) expire();
      else if (idle > IDLE - WARN && !warned) { warned = true; const { t, notify } = latest.current; notify({ title: t('Sesi akan berakhir'), description: t('Tidak ada aktivitas. Anda akan keluar otomatis dalam 1 menit.'), actionLabel: t('Tetap masuk'), onAction: bump, duration: WARN }); }
      else if (idle < 60e3 && Date.now() - ping > 10 * 60e3) { ping = Date.now(); api('/auth/me').catch(() => {}); }
    }, 5000);
    return () => { clearInterval(id); ev.forEach(e => removeEventListener(e, bump)); };
  }, [user, expire]);

  if (user === undefined) return null;
  if (!user) return <Login onAuth={setUser} />;
  return view === 'profile'
    ? <Profile user={user} onBack={() => setView('dash')} onUpdate={setUser} onDeleted={() => { setUser(null); setView('dash'); }} />
    : <Dashboard user={user} onLogout={() => setUser(null)} onProfile={() => setView('profile')} />;
}

export default function App() { return <AppProvider><ToastProvider><Root /></ToastProvider></AppProvider>; }
