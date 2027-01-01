// Satu set ikon garis (path lucide), 16px, stroke 1.5, warna mengikuti teks
const P = {
  x: 'M18 6 6 18M6 6l12 12',
  plus: 'M5 12h14M12 5v14',
  left: 'm15 18-6-6 6-6',
  right: 'm9 18 6-6-6-6',
};
export const Icon = ({ n, size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[n]} /></svg>
);
