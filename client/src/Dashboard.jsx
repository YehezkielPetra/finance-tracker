import { useEffect, useRef, useState } from 'react';
import { api, ymd, useApp, useToast, LangButton, ThemeButton } from './lib.jsx';
import { Input, Select, Eye } from './Field.jsx';
import DatePicker from './DatePicker.jsx';
import { CsvTools, Recurring } from './Extras.jsx';
import TxModal from './TxModal.jsx';
import { scribble } from './scribble.js';
import { Icon } from './Icons.jsx';

function Money({ v, id, cls = '', hide }) { // secondary action: angka menghitung naik
  const { rp, t, curSym } = useApp(), [x, setX] = useState(v), from = useRef(v);
  useEffect(() => {
    const a = from.current, t0 = performance.now(); let raf;
    const step = t => { const k = Math.min(1, (t - t0) / 600); setX(a + (v - a) * (1 - (1 - k) ** 3)); if (k < 1) raf = requestAnimationFrame(step); else from.current = v; };
    raf = requestAnimationFrame(step); return () => cancelAnimationFrame(raf);
  }, [v]);
  return <p id={id} className={'val ' + cls} aria-label={hide ? t('Disembunyikan') : undefined}>{hide ? `${curSym} ••••••` : rp(x)}</p>;
}

function Trend({ rows }) {
  const { rp, fmtMonth, t } = useApp(), ref = useRef(), [W, setW] = useState(600);
  useEffect(() => { const ro = new ResizeObserver(([e]) => setW(Math.max(320, Math.round(e.contentRect.width)))); ro.observe(ref.current); return () => ro.disconnect(); }, []);
  const H = 280, pad = 24, gap = (W - pad * 2) / Math.max(1, rows.length), bw = Math.max(16, Math.min(34, gap / 5));
  const max = Math.max(1, ...rows.flatMap(r => [r.income, r.expense])), empty = rows.every(r => !r.income && !r.expense);
  return (
    <div ref={ref}><svg viewBox={`0 0 ${W} ${H + 28}`} className="w-full" role="img">
      {rows.map((r, i) => {
        const [y, m] = r.month.split('-').map(Number), x = pad + i * gap + gap / 2, hi = r.income / max * H, he = r.expense / max * H, cur = i === rows.length - 1;
        return <g key={r.month} opacity={cur ? 1 : .5}>
          <title>{`${fmtMonth(y, m, { month: 'long', year: 'numeric' })}: +${rp(r.income)} / -${rp(r.expense)}`}</title>
          <rect className="tb" style={{ fill: 'var(--muted)', animationDelay: Math.min(i, 5) * 40 + 'ms' }} x={x - bw - 2} y={H - hi} width={bw} height={hi} rx="4" />
          <rect className="tb" style={{ fill: 'var(--acc)', animationDelay: Math.min(i, 5) * 40 + 20 + 'ms' }} x={x + 2} y={H - he} width={bw} height={he} rx="4" />
          <text x={x} y={H + 20} textAnchor="middle" fontSize="12" fill="var(--muted)" style={{ fontFamily: "'Geist Mono Variable',ui-monospace,monospace" }}>{fmtMonth(y, m, { month: 'short' }) + (i === 0 || m === 1 ? ' ' + y : '')}</text>
        </g>;
      })}
      {[.5, 1].map(k => <line key={k} x1={pad} x2={W - pad} y1={H - k * H} y2={H - k * H} stroke="currentColor" opacity=".12" strokeDasharray="4 6" />)}
      <line x1={pad} x2={W - pad} y1={H} y2={H} stroke="currentColor" opacity=".3" />
      {empty && <text x={W / 2} y={H / 2} textAnchor="middle" fontSize="14" fill="currentColor" opacity=".85">{t('Belum ada data pada periode ini')}</text>}
    </svg></div>
  );
}

export default function Dashboard({ user, onLogout, onProfile }) {
  const { t, rp, currency, curSym, fmtDate, fmtMonth, tz } = useApp(), notify = useToast(), n = new Date();
  const [from, setFrom] = useState(ymd(new Date(n.getFullYear(), n.getMonth(), 1))), [to, setTo] = useState(ymd(new Date(n.getFullYear(), n.getMonth() + 1, 0)));
  const [f, setF] = useState({ type: '', cat: '', q: '' }), [cats, setCats] = useState([]), [rows, setRows] = useState([]), [buds, setBuds] = useState([]), [recs, setRecs] = useState([]), [trend, setTrend] = useState([]);
  const [sum, setSum] = useState({ income: 0, expense: 0, balance: 0, periodBalance: 0, byCategory: [] }), [modal, setModal] = useState(null), [hide, setHide] = useState(() => localStorage.hideBalance === '1'), [tick, setTick] = useState(0);
  const [bc, setBc] = useState(''), [ba, setBa] = useState(''), [cn, setCn] = useState(''), [ct, setCt] = useState('expense');
  const PAGE = 50, [lim, setLim] = useState(PAGE), [dq, setDq] = useState(''), [busy, setBusy] = useState(''), [ren, setRen] = useState(null);
  const [loadSum, setLoadSum] = useState(true), [loadTx, setLoadTx] = useState(true), prevRange = useRef(''), prevTxKey = useRef('');
  const guard = (k, fn) => async e => { e?.preventDefault?.(); if (busy) return; setBusy(k); try { await fn(e); } finally { setBusy(''); } }; // cegah klik ganda
  const refresh = () => setTick(x => x + 1), month = from.slice(0, 7), out = e => e.status === 401 && onLogout();
  const budCats = cats.filter(c => c.type !== 'income'), typeOpts = [['expense', 'Pengeluaran'], ['income', 'Pendapatan'], ['both', 'Keduanya']].map(([value, l]) => ({ value, label: t(l) }));

  useEffect(() => { localStorage.hideBalance = hide ? '1' : '0'; }, [hide]);
  useEffect(() => { document.body.classList.add('dash'); return () => document.body.classList.remove('dash'); }, []);
  useEffect(() => { api('/categories').then(setCats).catch(out); }, [tick]);
  useEffect(() => { if (!budCats.some(c => String(c.id) === bc)) setBc(budCats[0] ? String(budCats[0].id) : ''); }, [cats]);
  useEffect(() => { const id = setTimeout(() => setDq(f.q), 300); return () => clearTimeout(id); }, [f.q]); // debounce pencarian
  useEffect(() => setLim(PAGE), [from, to, f.type, f.cat, dq]);
  useEffect(() => { // data yang tidak bergantung pada filter transaksi
    if (!from || !to) return; let alive = true;
    const key = `${from}|${to}`; if (prevRange.current !== key) { prevRange.current = key; setLoadSum(true); }
    const get = (p, set) => api(p).then(x => alive && set(x)).catch(out);
    Promise.all([
      get(`/summary?from=${from}&to=${to}`, setSum),
      get('/budgets?month=' + month, setBuds),
      get('/recurring', setRecs),
      get('/trend?months=6&end=' + month, setTrend)
    ]).finally(() => alive && setLoadSum(false));
    return () => { alive = false; };
  }, [from, to, tick]);
  useEffect(() => { // daftar transaksi (minta limit+1 untuk mengetahui masih ada data lagi atau tidak)
    if (!from || !to) return; let alive = true;
    const key = `${from}|${to}|${f.type}|${f.cat}|${dq}`; if (prevTxKey.current !== key) { prevTxKey.current = key; setLoadTx(true); }
    api('/transactions?' + new URLSearchParams({ from, to, type: f.type, category_id: f.cat, q: dq, limit: lim + 1 }))
      .then(x => alive && setRows(x)).catch(out).finally(() => alive && setLoadTx(false));
    return () => { alive = false; };
  }, [from, to, f.type, f.cat, dq, lim, tick]);

  const run = async () => { // catat transaksi berulang yang jatuh tempo (tanggal lokal pengguna)
    const r = await api('/recurring/run', { method: 'POST', body: { today: ymd(new Date()) } }).catch(() => ({ generated: 0 }));
    if (r.generated) { notify({ title: t('Transaksi berulang dicatat'), description: `${r.generated} ${t('transaksi ditambahkan otomatis')}` }); refresh(); }
  };
  useEffect(() => { run(); }, []);
  const budgetAlert = (r, edit) => { // peringatan saat budget kategori mencapai 80% / terlewati
    const b = r.budget; if (!b) return; const pct = b.spent / b.amount, before = (b.spent - Number(r.amount)) / b.amount;
    const over = pct >= 1 && (edit || before < 1), near = !over && !edit && pct >= .8 && before < .8; if (!over && !near) return;
    notify({ title: t(over ? 'Budget terlewati' : 'Budget hampir habis'), description: `${t(r.category_name)} · ${rp(b.spent)} / ${rp(b.amount)}`, duration: 7000, fuseColor: over ? "var(--neg)" : 'var(--acc)' });
  };
  const saved = (r, edit) => {
    setModal(null); refresh(); setTimeout(() => budgetAlert(r, edit), 400);
    notify({ title: t(edit ? 'Transaksi diperbarui' : 'Transaksi ditambahkan'), description: `${t(r.category_name)} · ${rp(r.amount)}`,
      ...(edit ? {} : { actionLabel: t('Urungkan'), onAction: async () => { await api('/transactions/' + r.id, { method: 'DELETE' }); refresh(); } }) });
  };
  const del = async () => { await api('/transactions/' + modal.id, { method: 'DELETE' }); setModal(null); refresh(); notify({ title: t('Transaksi dihapus') }); };
  const fail = er => notify({ title: t(er.message), fuseColor: "var(--neg)" });
  const setBudget = guard('bud', async () => {
    const v = parseFloat(ba); if (!(v > 0)) return;
    try { await api('/budgets', { method: 'PUT', body: { category_id: bc, amount: v } }); setBa(''); refresh(); notify({ title: t('Budget diatur'), description: `${t(budCats.find(c => String(c.id) === bc).name)} · ${rp(v)}` }); } catch (er) { fail(er); }
  });
  const addCat = guard('cat', async () => { try { await api('/categories', { method: 'POST', body: { name: cn, type: ct } }); notify({ title: t('Kategori ditambahkan'), description: cn }); setCn(''); refresh(); } catch (er) { fail(er); } });
  const rename = guard('ren', async () => { const name = ren.name.trim(); if (!name) return; try { await api('/categories/' + ren.id, { method: 'PUT', body: { name, type: ren.type } }); setRen(null); refresh(); } catch (er) { fail(er); } });
  const pickMonth = v => { const [y, m] = v.split('-').map(Number); if (y) { setFrom(ymd(new Date(y, m - 1, 1))); setTo(ymd(new Date(y, m, 0))); } };
  const shiftMonth = delta => { const [y, m] = month.split('-').map(Number); const d = new Date(y, m - 1 + delta, 1); setFrom(ymd(d)); setTo(ymd(new Date(d.getFullYear(), d.getMonth() + 1, 0))); };
  const bmax = Math.max(1, ...sum.byCategory.map(c => c.total));

  return (<div className="dash-ui">
    <div className="lg:grid lg:grid-cols-[5fr_7fr] min-h-screen">
      <aside className="scrim lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto p-5 lg:p-9 space-y-5">
        <header className="flex flex-wrap gap-3 items-center justify-between">
          <div><p className="muted text-sm">{user.name}</p>
            <div className="flex items-center gap-1">
              <h1 className="text-[28px] leading-8 font-medium">{fmtMonth(+month.slice(0, 4), +month.slice(5, 7), { month: 'long', year: 'numeric' })}</h1>
              <button type="button" className="icon-btn" aria-label={t('Bulan sebelumnya')} onClick={() => shiftMonth(-1)}><Icon n="left" /></button>
              <button type="button" className="icon-btn" aria-label={t('Bulan berikutnya')} onClick={() => shiftMonth(1)}><Icon n="right" /></button>
            </div>
          </div>
          <div className="flex gap-2"><LangButton />
            <ThemeButton />
            <button className="squash pill" onClick={onProfile}>{t('Profil')}</button>
            <button className="squash pill" onClick={async () => { await api('/auth/logout', { method: 'POST' }); await scribble(async () => { onLogout(); await new Promise(r => setTimeout(r, 450)); }); }}>{t('Keluar')}</button></div>
        </header>
        <section className="grid grid-cols-2 gap-3">
          <div className="card hero enter col-span-2 p-5 sm:p-6"><p className="lbl">{t('Saldo bersih')}</p>
            <button type="button" className="bal-eye" aria-pressed={hide} aria-label={t(hide ? 'Tampilkan saldo' : 'Sembunyikan saldo')} onClick={() => setHide(h => !h)}><Eye off={hide} /></button>
            {loadSum ? <><span className="skel h-11 w-48 max-w-full mt-2" /><span className="skel h-4 w-32 max-w-full mt-3" /></> : <>
              <Money id="s-bal" v={sum.balance} hide={hide} cls={!hide && sum.balance < 0 ? 'neg' : ''} />
              <p className="text-xs muted mt-2">{t('Periode ini')}: {hide ? `${curSym} ••••••` : `${sum.periodBalance > 0 ? '+' : sum.periodBalance < 0 ? '−' : ''}${rp(Math.abs(sum.periodBalance || 0))}`}</p></>}</div>
          <div className="card stat-in enter p-4" style={{ animationDelay: '50ms' }}><p className="lbl">{t('Pendapatan')}</p>{loadSum ? <span className="skel h-8 w-full max-w-[112px] mt-1" /> : <Money id="s-in" v={sum.income} hide={hide} />}</div>
          <div className="card stat-out enter p-4" style={{ animationDelay: '100ms' }}><p className="lbl">{t('Pengeluaran')}</p>{loadSum ? <span className="skel h-8 w-full max-w-[112px] mt-1" /> : <Money id="s-out" v={sum.expense} hide={hide} />}</div>
        </section>
        <section className="card p-5"><p className="lbl mb-3">{t('Pengeluaran per kategori')}</p>
          <div className="space-y-3">{loadSum ? [0, 1, 2].map(i => <div key={i} className="space-y-2"><div className="flex justify-between"><span className="skel h-4 w-28" /><span className="skel h-4 w-20" /></div><span className="skel h-2 w-full rounded-full" /></div>) : sum.byCategory.length ? sum.byCategory.map((c, i) => <div key={c.name} className="enter" style={{ animationDelay: Math.min(i, 5) * 40 + 'ms' }}>
            <div className="flex justify-between text-sm"><span>{t(c.name)}</span><span>{rp(c.total)}</span></div>
            <div className="h-2 rounded-full trk overflow-hidden"><div className={`bar fillg ${i === 0 ? 'lead' : ''} h-full rounded-full`} style={{ transform: `scaleX(${c.total / bmax})` }} /></div></div>) : <p className="text-sm muted">{t('Belum ada pengeluaran')}</p>}</div></section>
        <section className="card p-5"><p className="lbl mb-3">{t('Budget bulanan')}</p>
          <div className="space-y-3 mb-4">{loadSum ? [0, 1].map(i => <div key={i} className="space-y-2"><div className="flex justify-between"><span className="skel h-4 w-24" /><span className="skel h-4 w-28" /></div><span className="skel h-2 w-full rounded-full" /></div>) : buds.length ? buds.map(b => { const k = b.spent / b.amount; return <div key={b.category_id} className="enter">
            <div className="flex justify-between gap-2 text-sm"><span className="truncate">{t(b.name)}</span><span className="whitespace-nowrap muted">{rp(b.spent)} / {rp(b.amount)}</span></div>
            <div className="flex items-center gap-2 mt-1"><div className="h-2 flex-1 rounded-full trk overflow-hidden"><div className={`bar bud ${k >= 1 ? 'over' : k >= .8 ? 'warn' : ''} h-full rounded-full`} style={{ transform: `scaleX(${Math.min(1, k)})` }} /></div>
              <button type="button" className="icon-btn" aria-label={t('Hapus')} onClick={async () => { await api('/budgets/' + b.category_id, { method: 'DELETE' }); refresh(); }}><Icon n="x" /></button></div></div>; }) : <p className="text-sm muted">{t('Belum ada budget')}</p>}</div>
          <form onSubmit={setBudget} className="flex gap-2">
            <Select cls="flex-1" label={t('Kategori')} value={bc} onChange={setBc} options={budCats.map(c => ({ value: String(c.id), label: t(c.name) }))} />
            <Input cls="flex-1" label={`${t('Batas')} (${currency})`} type="number" inputMode="decimal" step="any" min="0.01" value={ba} onChange={e => setBa(e.target.value)} />
            <button className="squash btn-gold px-5 self-end h-12" disabled={!!busy}>{t('Atur')}</button></form></section>
        <Recurring cats={cats} recs={recs} refresh={refresh} run={run} />
      </aside>

      <main className="p-5 lg:p-9 space-y-4 pb-28 lg:pb-28">
        <section className="card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3"><p className="lbl">{t('Tren 6 bulan')}</p>
            <div className="flex gap-3 text-sm muted"><span className="flex items-center gap-1"><i className="dot" style={{ background: 'var(--muted)' }} />{t('Pendapatan')}</span><span className="flex items-center gap-1"><i className="dot" style={{ background: 'var(--acc)' }} />{t('Pengeluaran')}</span></div></div>
          {loadSum ? <div className="h-[280px] flex items-end justify-around gap-2 sm:gap-4 px-2 sm:px-6 pb-6 pt-8 overflow-hidden">{[65, 82, 58, 90, 72, 85].map((h, i) => <div key={i} className="flex items-end gap-1 h-full flex-1 min-w-0 justify-center"><span className="skel flex-1 max-w-[24px]" style={{ height: h + '%' }} /><span className="skel flex-1 max-w-[24px]" style={{ height: Math.round(h * .55) + '%' }} /></div>)}</div> : <Trend rows={trend} />}</section>
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl font-medium">{t('Transaksi')}</h2><CsvTools from={from} to={to} onDone={refresh} /></div>
        <div className="card p-3 grid grid-cols-2 sm:grid-cols-3 gap-2">
          <DatePicker mode="month" label={t('Bulan')} value={month} onChange={pickMonth} />
          <Select label={t('Tipe')} value={f.type} onChange={v => setF({ ...f, type: v })} options={[{ value: '', label: t('Semua tipe') }, { value: 'income', label: t('Pendapatan') }, { value: 'expense', label: t('Pengeluaran') }]} />
          <Select label={t('Kategori')} value={f.cat} onChange={v => setF({ ...f, cat: v })} options={[{ value: '', label: t('Semua kategori') }, ...cats.map(c => ({ value: String(c.id), label: t(c.name) }))]} />
          <DatePicker label={t('Dari tanggal')} value={from} onChange={setFrom} />
          <DatePicker label={t('Sampai tanggal')} value={to} onChange={setTo} />
          <Input cls="col-span-2 sm:col-span-1" label={t('Cari catatan…')} value={f.q} onChange={e => setF({ ...f, q: e.target.value })} />
        </div>
        <p className="text-sm muted leading-relaxed"><span className="font-medium ink">{t('Periode')}: {fmtDate(from)} – {fmtDate(to)}</span> · {t('Zona waktu Anda')}: {tz.name} ({tz.off})<br />{t('Tanggal transaksi disimpan sebagai tanggal kalender dan tampil sama di semua zona waktu.')}</p>
        <ul className="scroll space-y-3" aria-busy={loadTx}>{loadTx ? [0, 1, 2, 3].map(i => <li key={i} className="card !p-3 flex items-center justify-between gap-3"><div className="space-y-2 flex-1 min-w-0"><span className="skel h-4 w-28 max-w-full" /><span className="skel h-3.5 w-40 max-w-full" /></div><span className="skel h-5 w-20 shrink-0" /></li>) : rows.length ? rows.slice(0, lim).map((r, i) => <li key={r.id} onClick={() => setModal(r)} style={{ animationDelay: Math.min(i, 5) * 40 + 'ms' }} className={`card row ${r.type === 'income' ? 'in' : 'out'} enter !p-3 flex items-center justify-between cursor-pointer squash`}>
          <div className="min-w-0"><p className="font-medium truncate">{t(r.category_name)}</p><p className="text-sm muted truncate">{fmtDate(r.transaction_date)}{r.note ? ' · ' + r.note : ''}</p></div>
          <p className={'font-medium whitespace-nowrap pl-3 ' + (r.type === 'income' ? 'inc' : 'exp')}>{r.type === 'income' ? '+' : '−'}{rp(r.amount)}</p></li>) : <div className="text-center py-6 space-y-2"><p className="text-sm muted">{t('Tidak ada transaksi')}</p>{!f.type && !f.cat && !dq && <button type="button" className="squash pill" onClick={() => shiftMonth(-1)}>{t('Lihat bulan sebelumnya')}</button>}</div>}</ul>
        {rows.length > lim && <button type="button" className="squash pill w-full" onClick={() => setLim(l => l + PAGE)}>{t('Muat lebih banyak')}</button>}
        <section className="card p-5"><p className="lbl mb-3">{t('Kategori saya')}</p>
          <ul className="flex flex-wrap gap-2 mb-4">{cats.map((c, i) => <li key={c.id} className={`enter chip ${c.builtin ? '' : 'edit'}`} style={{ animationDelay: Math.min(i, 5) * 40 + 'ms' }} onClick={() => !c.builtin && setRen({ id: c.id, name: c.name, type: c.type })}>{t(c.name)}</li>)}</ul>
          {ren && <form onSubmit={rename} className="flex gap-2 mb-4">
            <Input cls="flex-1" label={t('Nama kategori')} required maxLength={60} value={ren.name} onChange={e => setRen({ ...ren, name: e.target.value })} />
            <button className="squash btn-gold px-5" disabled={!!busy}>{t('Simpan')}</button>
            <button type="button" className="squash pill" onClick={() => setRen(null)}>{t('Batal')}</button></form>}
          <form onSubmit={addCat} className="flex gap-2">
            <Input cls="flex-1" label={t('Kategori baru')} required value={cn} onChange={e => setCn(e.target.value)} />
            <Select cls="!w-40" label={t('Tipe')} value={ct} onChange={setCt} options={typeOpts} />
            <button className="squash btn-gold px-5 self-end h-12" aria-label={t('Tambah')} disabled={!!busy}><Icon n="plus" /></button></form></section>
      </main>
      <button id="add" className="squash btn-gold fixed z-30" onClick={() => setModal({})}><Icon n="plus" size={18} />{t('Tambah Transaksi')}</button>
    </div>
    <TxModal tx={modal} cats={cats} onClose={() => setModal(null)} onSaved={saved} onDelete={del} />
  </div>);
}
