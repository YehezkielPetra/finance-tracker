import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { EN } from './en.js';

export const api = async (p, o = {}) => {
  const r = await fetch('/api' + p, { method: o.method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'finance-app' }, body: o.body && JSON.stringify(o.body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { if (r.status === 401 && !p.startsWith('/auth/')) window.dispatchEvent(new Event('session-expired')); throw Object.assign(new Error(d.error || 'Terjadi kesalahan'), { status: r.status }); }
  return d;
};
export const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const Ctx = createContext(null), has = k => Object.prototype.hasOwnProperty.call(EN, k);
export const useApp = () => useContext(Ctx);
export const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);
const tzOff = () => { try { return new Intl.DateTimeFormat('en', { timeZoneName: 'shortOffset' }).formatToParts(new Date()).find(p => p.type === 'timeZoneName').value; } catch { return 'UTC'; } };

export const CURRENCIES = {
  IDR: { sym: 'Rp', label: 'IDR — Rupiah (Rp)', loc: l => (l === 'id' ? 'id-ID' : 'en-ID'), max: 0 },
  USD: { sym: '$', label: 'USD — US Dollar ($)', loc: () => 'en-US', max: 2 },
  VND: { sym: '₫', label: 'VND — Vietnamese Dong (₫)', loc: () => 'vi-VN', max: 0 },
};

export function AppProvider({ children }) {
  const [lang, setLang] = useState(() => localStorage.lang || ((navigator.language || '').startsWith('id') ? 'id' : 'en'));
  const [dark, setDark] = useState(() => localStorage.theme !== 'light');
  const [currency, setCurrency] = useState(() => (CURRENCIES[localStorage.currency] ? localStorage.currency : 'IDR'));
  useEffect(() => { document.documentElement.classList.toggle('dark', dark); localStorage.theme = dark ? 'dark' : 'light'; }, [dark]);
  useEffect(() => { document.documentElement.lang = lang; localStorage.lang = lang; document.title = lang === 'en' ? 'Finance Tracker' : 'Catatan Keuangan'; }, [lang]);
  useEffect(() => { localStorage.currency = currency; }, [currency]);
  const v = useMemo(() => {
    const loc = lang === 'id' ? 'id-ID' : 'en-US', c = CURRENCIES[currency] || CURRENCIES.IDR;
    const nf = new Intl.NumberFormat(c.loc(lang), { style: 'currency', currency, minimumFractionDigits: 0, maximumFractionDigits: c.max });
    return {
      lang, dark, currency, curSym: c.sym, setLang, setDark, setCurrency, tz: { name: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', off: tzOff() },
      t: s => (lang === 'en' && has(s)) ? EN[s] : s, rp: n => nf.format(n),
      // tanggal transaksi = tanggal kalender; diformat dengan UTC agar tidak bergeser antar zona waktu
      fmtMonth: (y, m, o) => new Intl.DateTimeFormat(loc, { ...o, timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1))),
      fmtDate: s => { if (!s) return ''; const [y, m, d] = s.split('-').map(Number); return new Intl.DateTimeFormat(loc, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d))); }
    };
  }, [lang, dark, currency]);
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>;
}
export const LangButton = () => { const { lang, setLang } = useApp(); return <button className="squash pill" onClick={() => setLang(lang === 'id' ? 'en' : 'id')}>{lang === 'id' ? 'EN' : 'ID'}</button>; };

export const ThemeButton = () => { const { setDark, t } = useApp(); return <button className="squash pill" aria-label={t('Tema')} onClick={() => setDark(d => !d)}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="12" cy="12" r="9" /><path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor" /></svg></button>; };
