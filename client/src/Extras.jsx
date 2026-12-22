import { useEffect, useRef, useState } from 'react';
import { api, ymd, useApp, useToast } from './lib.jsx';
import { Input, Select } from './Field.jsx';
import DatePicker from './DatePicker.jsx';
import { Icon } from './Icons.jsx';

const TYPES = { income: 'income', pendapatan: 'income', pemasukan: 'income', masuk: 'income', expense: 'expense', pengeluaran: 'expense', keluar: 'expense' };
const num = s => { s = String(s || '').replace(/[^\d.,-]/g, ''); if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); else if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); else s = s.replace(/,/g, ''); return Number(s); };
function parseCSV(text) { // pemisah koma atau titik-koma (Excel lokal Indonesia), mendukung tanda kutip
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',' || ch === ';') { row.push(cur); cur = ''; }
    else if (ch === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else if (ch !== '\r') cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows;
}

export function CsvTools({ from, to, onDone }) {
  const { t } = useApp(), notify = useToast(), file = useRef();
  const onFile = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      const rows = parseCSV((await f.text()).replace(/^\uFEFF/, '')).filter(r => r.some(c => c.trim())), head = (rows.shift() || []).map(h => h.trim().toLowerCase());
      const idx = names => head.findIndex(h => names.includes(h)), I = { date: idx(['date', 'tanggal']), type: idx(['type', 'tipe']), category: idx(['category', 'kategori']), amount: idx(['amount', 'nominal', 'jumlah']), note: idx(['note', 'catatan']) };
      if (I.date < 0 || I.type < 0 || I.category < 0 || I.amount < 0) return notify({ title: t('File CSV tidak terbaca'), description: t('Kolom wajib: tanggal, tipe, kategori, nominal') });
      if (rows.length > 1000) notify({ title: t('Maksimal 1000 baris per impor'), description: `${rows.length - 1000} ${t('dilewati')}` });
      const out = rows.slice(0, 1000).map(r => ({ date: (r[I.date] || '').trim(), type: TYPES[(r[I.type] || '').trim().toLowerCase()], category: (r[I.category] || '').trim(), amount: num(r[I.amount]), note: I.note >= 0 ? (r[I.note] || '').trim() : '' }));
      const r = await api('/import', { method: 'POST', body: { rows: out } });
      notify({ title: `${r.imported} ${t('transaksi diimpor')}`, description: r.skipped ? `${r.skipped} ${t('dilewati')}` : undefined }); onDone();
    } catch (er) { notify({ title: t('File CSV tidak terbaca'), description: t(er.message) }); }
  };
  return (
    <div className="flex gap-2">
      <a className="squash pill" href={`/api/export.csv?from=${from}&to=${to}`} download>{t('Ekspor CSV')}</a>
      <button type="button" className="squash pill" onClick={() => file.current.click()}>{t('Impor CSV')}</button>
      <input ref={file} type="file" accept=".csv,text/csv" hidden onChange={onFile} />
    </div>
  );
}

export function Recurring({ cats, recs, refresh, run }) {
  const { t, rp, currency, fmtDate } = useApp(), notify = useToast();
  const [f, setF] = useState({ type: 'expense', category_id: '', amount: '', frequency: 'monthly', start_date: ymd(new Date()), note: '' });
  const opts = cats.filter(c => c.type === 'both' || c.type === f.type), [busy, setBusy] = useState(false);
  useEffect(() => { if (!opts.some(c => String(c.id) === f.category_id)) setF(x => ({ ...x, category_id: opts[0] ? String(opts[0].id) : '' })); }, [f.type, cats]);
  const add = async e => {
    e.preventDefault(); const amount = parseFloat(f.amount); if (busy || !(amount > 0)) return; setBusy(true);
    try { await api('/recurring', { method: 'POST', body: { ...f, amount } }); setF({ ...f, amount: '', note: '' }); notify({ title: t('Berulang ditambahkan') }); await run(); refresh(); }
    catch (er) { notify({ title: t(er.message), fuseColor: "var(--neg)" }); } finally { setBusy(false); }
  };
  return (
    <section className="card p-5"><p className="lbl mb-3">{t('Transaksi berulang')}</p>
      <div className="space-y-3 mb-4">{recs.length ? recs.map(r => (
        <div key={r.id} className="enter flex items-center justify-between gap-2 text-sm">
          <div className="min-w-0"><p className="font-medium truncate">{t(r.category_name)} · <span className={r.type === 'income' ? 'inc' : 'exp'}>{rp(r.amount)}</span></p>
            <p className="muted truncate">{t(r.frequency === 'weekly' ? 'Mingguan' : 'Bulanan')} · {t('Berikutnya')}: {fmtDate(r.next_date)}</p></div>
          <button type="button" className="icon-btn" aria-label={t('Hapus')} onClick={async () => { await api('/recurring/' + r.id, { method: 'DELETE' }); refresh(); }}><Icon n="x" /></button>
        </div>)) : <p className="text-sm muted">{t('Belum ada transaksi berulang')}</p>}</div>
      <form onSubmit={add} className="grid grid-cols-2 gap-2">
        <Select label={t('Tipe')} value={f.type} onChange={v => setF({ ...f, type: v })} options={[{ value: 'expense', label: t('Pengeluaran') }, { value: 'income', label: t('Pendapatan') }]} />
        <Select label={t('Kategori')} value={f.category_id} onChange={v => setF({ ...f, category_id: v })} options={opts.map(c => ({ value: String(c.id), label: t(c.name) }))} />
        <Input label={`${t('Nominal')} (${currency})`} type="number" inputMode="decimal" step="any" min="0.01" value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} />
        <Select label={t('Frekuensi')} value={f.frequency} onChange={v => setF({ ...f, frequency: v })} options={[{ value: 'monthly', label: t('Bulanan') }, { value: 'weekly', label: t('Mingguan') }]} />
        <DatePicker label={t('Mulai tanggal')} value={f.start_date} onChange={v => setF({ ...f, start_date: v })} />
        <Input label={t('Catatan (opsional)')} maxLength={500} value={f.note} onChange={e => setF({ ...f, note: e.target.value })} />
        <button className="squash btn-gold col-span-2 py-3" disabled={busy}>{t('Tambah')}</button>
      </form>
    </section>
  );
}
