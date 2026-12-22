import { useEffect, useRef, useState } from 'react';
import { api, ymd, useApp } from './lib.jsx';
import { Input, Select } from './Field.jsx';
import DatePicker from './DatePicker.jsx';
import HoldButton from './components/HoldButton.jsx';

// tx: null = tertutup, {} = baru, {id,...} = edit
export default function TxModal({ tx, cats, onClose, onSaved, onDelete }) {
  const { t, currency } = useApp(), open = tx !== null, sheet = useRef(), amt = useRef(), y0 = useRef(null);
  const [type, setType] = useState('expense'), [amount, setAmount] = useState(''), [cat, setCat] = useState(''), [date, setDate] = useState(''), [note, setNote] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const opts = cats.filter(c => c.type === 'both' || c.type === type);
  useEffect(() => { if (!open) return; setType(tx.type || 'expense'); setAmount(tx.amount ?? ''); setCat(tx.category_id ? String(tx.category_id) : ''); setDate(tx.transaction_date || ymd(new Date())); setNote(tx.note || ''); setErr(''); }, [tx]);
  useEffect(() => { if (open && !opts.some(c => String(c.id) === cat)) setCat(opts[0] ? String(opts[0].id) : ''); }, [type, cats, open, cat]);
  useEffect(() => { const k = e => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onClose]);
  const shake = el => { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); };
  const submit = async e => {
    e.preventDefault(); if (busy) return; const n = parseFloat(amount);
    if (!(n > 0)) { setErr(t('Nominal harus lebih dari 0')); shake(amt.current); return; }
    setBusy(true);
    try {
      const body = { type, amount: n, category_id: cat, transaction_date: date, note };
      onSaved(tx.id ? await api('/transactions/' + tx.id, { method: 'PUT', body }) : await api('/transactions', { method: 'POST', body }), !!tx.id);
    } catch (er) { setErr(t(er.message)); shake(sheet.current); } finally { setBusy(false); }
  };
  const drag = (e, end) => { // rubber banding: tarik ke bawah menutup, ke atas = perlawanan elastis
    if (y0.current === null) return; const dy = e.clientY - y0.current, s = sheet.current;
    if (!end) { s.style.transform = `translateY(${dy > 0 ? dy : -Math.sqrt(-dy) * 3}px)`; return; }
    y0.current = null; s.classList.remove('drag'); s.style.transform = ''; if (dy > 120) onClose();
  };
  return (
    <div className={`backdrop fixed inset-0 z-40 flex items-end sm:items-center justify-center ${open ? 'open' : ''}`} onClick={e => e.target === e.currentTarget && onClose()}>
      <form id="tx-form" ref={sheet} onSubmit={submit} className="sheet card w-full sm:max-w-md p-6 space-y-3">
        <div className="mx-auto w-12 h-1 rounded-full cursor-grab touch-none" style={{ background: 'var(--pbd2)' }}
          onPointerDown={e => { y0.current = e.clientY; e.currentTarget.setPointerCapture(e.pointerId); sheet.current.classList.add('drag'); }}
          onPointerMove={e => drag(e, false)} onPointerUp={e => drag(e, true)} onPointerCancel={e => drag(e, true)} />
        <h2 className="font-medium text-lg">{t(tx?.id ? 'Edit Transaksi' : 'Tambah Transaksi')}</h2>
        <div className="grid grid-cols-2 gap-2">
          {[['expense', 'Pengeluaran'], ['income', 'Pendapatan']].map(([v, l]) => <button key={v} type="button" onClick={() => setType(v)} className={`squash seg ${type === v ? 'on' : ''}`}>{t(l)}</button>)}
        </div>
        <div ref={amt}><Input label={`${t('Nominal')} (${currency})`} type="number" inputMode="decimal" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} /></div>
        <Select label={t('Kategori')} value={cat} onChange={setCat} options={opts.map(c => ({ value: String(c.id), label: t(c.name) }))} />
        <DatePicker label={t('Tanggal')} value={date} onChange={setDate} />
        <Input label={t('Catatan (opsional)')} maxLength={500} value={note} onChange={e => setNote(e.target.value)} />
        <p className="text-sm exp min-h-[1.25rem]">{err}</p>
        <div className="flex gap-2">
          {tx?.id && <HoldButton size="md" glow={false} radius={10} className="!h-12" backgroundColor="var(--pin)" fillColor="var(--neg)" textColor="var(--ink)" fillTextColor="#FFFFFF" holdTime={1500}
            doneLabel={t('Terhapus')} onHold={() => setTimeout(onDelete, 650)}>{t('Tahan untuk hapus')}</HoldButton>}
          <button className="squash btn-gold flex-1 py-3" disabled={busy}>{t('Simpan Transaksi')}</button>
        </div>
      </form>
    </div>
  );
}
