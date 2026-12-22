// Transisi antar layar: tirai warna latar memudar masuk -> mid() -> memudar keluar (opacity saja, 150 ms)
export async function scribble(mid) {
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) return mid();
  const veil = document.createElement('div');
  veil.style.cssText = 'position:fixed;inset:0;z-index:100;background:var(--bg);pointer-events:none';
  document.body.appendChild(veil);
  const fade = (from, to) => veil.animate([{ opacity: from }, { opacity: to }], { duration: 150, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' }).finished;
  try { await fade(0, 1); await mid(); await fade(1, 0); } finally { veil.remove(); }
}
