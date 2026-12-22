import { useId, useState } from 'react';
import GlideSelect from './components/GlideSelect.jsx';
import { useApp } from './lib.jsx';

export const Field = ({ label, cls = '', al, children, extra, htmlFor }) => <div className={`fld ${al ? 'al' : ''} ${cls}`}>{children}<label htmlFor={htmlFor}>{label}</label>{extra}</div>;

export const Eye = ({ off }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" />{off && <path d="M4 4l16 16" />}
  </svg>
);

// Kolom password otomatis punya tombol tampilkan/sembunyikan
export const Input = ({ label, cls, al, ...p }) => {
  const { t } = useApp(), [show, setShow] = useState(false), pw = p.type === 'password', uid = useId(), id = p.id || uid;
  return (
    <Field label={label} cls={cls} al htmlFor={id}
      extra={pw && <button type="button" className="pw-eye" aria-pressed={show} aria-label={t(show ? 'Sembunyikan password' : 'Tampilkan password')}
        onMouseDown={e => e.preventDefault()} onClick={() => setShow(s => !s)}><Eye off={show} /></button>}>
      <input id={id} className={`inp${pw ? ' has-eye' : ''}`} placeholder=" " {...p} type={pw && show ? 'text' : p.type} />
    </Field>
  );
};

export const Select = ({ label, cls, value, onChange, options }) => (
  <Field label={label} cls={cls} al>
    <GlideSelect options={options} value={value} onChange={onChange} ariaLabel={label} placeholder="" showTags={false} size="lg" radius={12}
      surfaceColor="var(--pbg)" highlightColor="var(--hl)" textColor="var(--ink)" accentColor="var(--acc-text)" />
  </Field>
);
