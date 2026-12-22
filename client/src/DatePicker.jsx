import { useEffect, useRef, useState } from 'react';
import { useApp, ymd } from './lib.jsx';
import { Field } from './Field.jsx';

const Ico = ({ d }) => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;
const pad = n => String(n).padStart(2, '0');

// Kalender kustom (menggantikan pemilih tanggal bawaan browser). Semua perhitungan memakai UTC agar tanggal tidak bergeser antar zona waktu.
export default function DatePicker({ label, value, onChange, mode = 'date', cls = '' }) {
  const { t, lang, fmtDate, fmtMonth } = useApp(), root = useRef(), today = ymd(new Date());
  const [st, setSt] = useState('closed'), [view, setView] = useState({ y: 0, m: 0, months: false }), [pos, setPos] = useState({});
  const close = () => { setSt(s => (s === 'open' ? 'closing' : s)); setTimeout(() => setSt(s => (s === 'closing' ? 'closed' : s)), 120); };
  const open = () => {
    const r = root.current.getBoundingClientRect(), [y, m] = (value || today).split('-').map(Number);
    setPos({ up: r.bottom + 380 > innerHeight && r.top > 380, right: r.left + 304 > innerWidth });
    setView({ y, m: m - 1, months: mode === 'month' }); setSt('open');
  };
  useEffect(() => {
    if (st !== 'open') return undefined;
    const down = e => { if (!root.current.contains(e.target)) close(); };
    const key = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    addEventListener('pointerdown', down, true); addEventListener('keydown', key, true);
    return () => { removeEventListener('pointerdown', down, true); removeEventListener('keydown', key, true); };
  }, [st]);
  const pick = v => { onChange(v); close(); root.current.querySelector('.dp__trigger').focus(); };

  const { y, m } = view, loc = lang === 'id' ? 'id-ID' : 'en-US', startDow = lang === 'id' ? 1 : 0;
  const lead = (new Date(Date.UTC(y, m, 1)).getUTCDay() - startDow + 7) % 7;
  const cells = Array.from({ length: 42 }, (_, i) => new Date(Date.UTC(y, m, 1 - lead + i)));
  const dows = Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(loc, { weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2023, 0, 1 + startDow + i))));
  const go = n => setView(v => { if (v.months) return { ...v, y: v.y + n }; const d = new Date(Date.UTC(v.y, v.m + n, 1)); return { ...v, y: d.getUTCFullYear(), m: d.getUTCMonth() }; });
  const text = !value ? '' : mode === 'month' ? fmtMonth(+value.slice(0, 4), +value.slice(5, 7), { month: 'long', year: 'numeric' }) : fmtDate(value);

  return (
    <Field label={label} cls={cls} al>
      <div className="dp" ref={root}>
        <button type="button" className="dp__trigger" aria-haspopup="dialog" aria-expanded={st === 'open'} onClick={() => (st === 'open' ? close() : open())}>
          <span className="truncate">{text}</span>
          <span className="dp__ico"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M3 10h18M8 3v4M16 3v4" /></svg></span>
        </button>
        {st !== 'closed' && (
          <div className="dp__pop" role="dialog" aria-label={label} data-up={pos.up ? '' : undefined} data-right={pos.right ? '' : undefined} data-closing={st === 'closing' ? '' : undefined}>
            <div className="dp__head">
              <button type="button" className="dp__nav" aria-label="Previous" onClick={() => go(-1)}><Ico d="M15 6l-6 6 6 6" /></button>
              {view.months || mode === 'month'
                ? <span className="dp__title">{y}</span>
                : <button type="button" className="dp__title" onClick={() => setView({ ...view, months: true })}>{fmtMonth(y, m + 1, { month: 'long', year: 'numeric' })}</button>}
              <button type="button" className="dp__nav" aria-label="Next" onClick={() => go(1)}><Ico d="M9 6l6 6-6 6" /></button>
            </div>
            {view.months ? (
              <div className="dp__months">{Array.from({ length: 12 }, (_, i) => {
                const key = `${y}-${pad(i + 1)}`, sel = mode === 'month' ? value === key : (value || '').startsWith(key);
                return <button type="button" key={i} className={`dp__day ${sel ? 'sel' : ''} ${today.startsWith(key) ? 'today' : ''}`}
                  onClick={() => (mode === 'month' ? pick(key) : setView({ y, m: i, months: false }))}>{fmtMonth(y, i + 1, { month: 'short' })}</button>;
              })}</div>
            ) : (
              <div className="dp__grid">
                {dows.map(d => <span key={d} className="dp__dow">{d}</span>)}
                {cells.map(d => { const s = d.toISOString().slice(0, 10);
                  return <button type="button" key={s} onClick={() => pick(s)} className={`dp__day ${d.getUTCMonth() !== m ? 'out' : ''} ${s === value ? 'sel' : ''} ${s === today ? 'today' : ''}`}>{d.getUTCDate()}</button>; })}
              </div>
            )}
            <div className="dp__foot">
              <button type="button" className="dp__link" onClick={() => pick(mode === 'month' ? today.slice(0, 7) : today)}>{t(mode === 'month' ? 'Bulan ini' : 'Hari ini')}</button>
              {mode !== 'month' && view.months && <button type="button" className="dp__link" onClick={() => setView({ ...view, months: false })}>{t('Tanggal')}</button>}
            </div>
          </div>
        )}
      </div>
    </Field>
  );
}
