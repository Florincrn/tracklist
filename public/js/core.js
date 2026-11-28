// Global state, API helpers, formatting, modals, and toasts.
export const S = { data: null, rerender: () => {} };

export async function api(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  let out = null;
  try { out = await res.json(); } catch { /* empty body */ }
  if (!res.ok) throw new Error(out?.error || `Error ${res.status}`);
  return out;
}

export async function refresh() {
  S.data = await api('GET', '/api/state');
}

// Mutates data, reloads server state, and re-renders active view
export async function mutate(method, url, body) {
  try {
    const out = await api(method, url, body);
    await refresh();
    S.rerender();
    return out;
  } catch (e) {
    toast(e.message, 'error');
    throw e;
  }
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const icon = (name, extra = '') => `<i class="ph ph-${name} ${extra}"></i>`;

export function currencyCode() {
  return setting('currency', 'USD');
}

const fmtCache = new Map();
function moneyFormatters(code) {
  let pair = fmtCache.get(code);
  if (!pair) {
    pair = [
      new Intl.NumberFormat('en-US', { style: 'currency', currency: code, maximumFractionDigits: 0 }),
      new Intl.NumberFormat('en-US', { style: 'currency', currency: code, minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    ];
    fmtCache.set(code, pair);
  }
  return pair;
}

// Whole numbers drop decimals ($1,000); fractional amounts always keep 2 decimals ($12.50)
export const money = (n) => {
  const v = Math.round((n || 0) * 100) / 100 || 0;
  const [whole, dec] = moneyFormatters(currencyCode());
  return (Number.isInteger(v) ? whole : dec).format(v);
};
export const ron = money;

export function localDate(d = new Date()) {
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export const today = () => localDate();
export const thisMonth = () => today().slice(0, 7);
export function shiftMonth(ym, delta) {
  const [y, m] = ym.split('-').map(Number);
  return localDate(new Date(y, m - 1 + delta, 1)).slice(0, 7);
}
export function addDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  return localDate(new Date(y, m - 1, d + n));
}
export function parseDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

const dayFmt = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
export function fmtDate(iso) {
  if (!iso) return '';
  const t = today();
  if (iso === t) return 'Today';
  if (iso === addDays(t, 1)) return 'Tomorrow';
  if (iso === addDays(t, -1)) return 'Yesterday';
  return dayFmt.format(parseDate(iso));
}
export const monthName = (ym) => new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(parseDate(`${ym}-01`));
export const longToday = () => new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date());

export function dur(sec) {
  sec = Math.round(sec || 0);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m) return `${m}m`;
  return sec ? `${sec}s` : '0m';
}
export function clock(ms) {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const p = (x) => String(x).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`;
}

export function setting(key, fallback) {
  const v = S.data?.settings?.[key];
  return v === undefined || v === null || v === '' ? fallback : v;
}

export function toast(msg, kind = '') {
  const box = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

// Generic form modal. fields: HTML string; onSubmit(obj) may throw to display an inline error.
export function openModal({ title, fields, submit = 'Save', onSubmit, onOpen }) {
  const dlg = document.getElementById('modal');
  dlg.innerHTML = `
    <form method="dialog" novalidate>
      <h3>${esc(title)}</h3>
      ${fields}
      <div class="form-error" role="alert"></div>
      <div class="foot">
        <button type="button" class="btn btn-ghost" data-close>Cancel</button>
        <button type="submit" class="btn btn-primary">${esc(submit)}</button>
      </div>
    </form>`;
  const form = dlg.querySelector('form');
  const err = dlg.querySelector('.form-error');
  dlg.querySelector('[data-close]').onclick = () => dlg.close();
  const submitBtn = form.querySelector('button[type="submit"]');
  let busy = false;
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (busy) return; // prevent double-click / double Enter
    busy = true;
    submitBtn.disabled = true;
    const obj = Object.fromEntries(new FormData(form).entries());
    try {
      await onSubmit(obj);
      dlg.close();
    } catch (ex) {
      err.textContent = ex.message;
    } finally {
      busy = false;
      submitBtn.disabled = false;
    }
  };
  dlg.showModal();
  onOpen?.(dlg);
  dlg.querySelector('input, select, textarea')?.focus();
}

export function confirmModal(title, text, label = 'Delete') {
  return new Promise((resolve) => {
    let ok = false;
    openModal({
      title,
      fields: `<p class="muted" style="margin:0">${esc(text)}</p>`,
      submit: label,
      onSubmit: () => { ok = true; },
    });
    document.getElementById('modal').addEventListener('close', () => resolve(ok), { once: true });
  });
}

export const optionList = (items, selected) =>
  items.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(selected ?? '') ? 'selected' : ''}>${esc(l)}</option>`).join('');
