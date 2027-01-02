/* Small DOM helpers, unique ids, theme colors and the toast. */

export const $ = (id) => document.getElementById(id);
export const el = (tag, attrs, ...kids) => {
  const e = document.createElement(tag);
  for (const k in attrs || {}) {
    const v = attrs[k];
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k in e && k !== 'list' && k !== 'style') e[k] = v;
    else e.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null) e.append(c);
  return e;
};
/* Whether a key or clipboard event is aimed at a text field, which keeps its own behaviour */
export const inField = (t) =>
  !!t &&
  !!t.matches &&
  t.matches('input:not([type=checkbox]):not([type=range]):not([type=color]),select,textarea');
let uidN = 0;
export const uid = (p) =>
  p + Date.now().toString(36).slice(-5) + (uidN++).toString(36) + Math.random().toString(36).slice(2, 4);

let toastTimer;
export function toast(m) {
  const t = $('toast');
  t.textContent = m;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), 4200);
}
export const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
