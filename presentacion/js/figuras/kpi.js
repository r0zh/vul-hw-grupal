// Cifras que ruedan, como un cuentakilómetros: cada dígito es una columna 0-9 que se desplaza desde el valor anterior,
// escalonada de izquierda a derecha. El valor final está en el HTML (con su data-cifra): sin JS, y en el PDF, se ve ese.
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const DIG = [...'0123456789'].map((d) => `<span>${d}</span>`).join('');

export function roll(el, text, { instant = false } = {}) {
  text = String(text);
  const prevDigits = (el.dataset.v || '').replace(/\D/g, ''), digits = text.replace(/\D/g, '');
  const shape = text.replace(/\d/g, '0');
  if (el.dataset.k !== shape) { // cambia la forma (nº de cifras, comas): rehace las columnas en el valor previo
    el.innerHTML = [...text].map((c) => (/\d/.test(c)
      ? '<span class="rd"><span class="rs">' + DIG + '</span></span>'
      : `<span class="rp">${c === ' ' ? '&nbsp;' : c}</span>`)).join('');
    el.dataset.k = shape;
    el.querySelectorAll('.rs').forEach((s, i) => {
      const j = prevDigits.length - (digits.length - i);
      s.style.transition = 'none';
      s.style.transform = `translateY(-${(j >= 0 ? +prevDigits[j] : 0) * 1.1}em)`;
    });
    void el.offsetWidth;
    el.querySelectorAll('.rs').forEach((s) => { s.style.transition = ''; });
  }
  el.querySelectorAll('.rs').forEach((s, i) => {
    if (instant) s.style.transition = 'none';
    s.style.transitionDelay = (RM || instant ? 0 : i * 45) + 'ms';
    s.style.transform = `translateY(-${+digits[i] * 1.1}em)`;
  });
  if (instant) { void el.offsetWidth; el.querySelectorAll('.rs').forEach((s) => { s.style.transition = ''; }); }
  el.dataset.v = text;
  el.setAttribute('aria-label', text);
}
