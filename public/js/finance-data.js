// Finance calculations & shared modals (used by Finance and Today).
import { S, thisMonth, shiftMonth, mutate, esc, optionList, openModal, today, currencyCode } from './core.js';
import { colorAt } from './charts.js';

export function catIcon(name = '') {
  const n = name.toLowerCase();
  if (/m[aâ]nc|food|grocer|restaur|supermarket|dining/.test(n)) return 'fork-knife';
  if (/abon|stream|subscr/.test(n)) return 'repeat';
  if (/transp|benzin|fuel|gas|uber|taxi|auto|commut/.test(n)) return 'car';
  if (/chiri|rent|utilit|housing|casa|cas[aă]|home/.test(n)) return 'house';
  if (/sport|gym|fitness|sal[aă]/.test(n)) return 'barbell';
  if (/s[aă]n[aă]t|health|pharm|farm|med/.test(n)) return 'first-aid';
  if (/haine|cloth|shop|cump/.test(n)) return 'shopping-bag';
  if (/distr|entertain|ie[sș]ir|fun|joc|game/.test(n)) return 'confetti';
  return 'tag';
}

export const catColor = (id) => colorAt(Math.max(0, S.data.categories.findIndex((c) => c.id === id)));
export const catName = (id) => S.data.categories.find((c) => c.id === id)?.name || 'Uncategorized';

export function txFor(period) {
  const all = S.data.transactions;
  if (period === 'all') return all;
  const ym = period === 'prev' ? shiftMonth(thisMonth(), -1) : (period === 'month' ? thisMonth() : period);
  return all.filter((t) => t.date.startsWith(ym));
}

export function totals(list) {
  let income = 0;
  let expense = 0;
  for (const t of list) t.type === 'income' ? (income += t.amount) : (expense += t.amount);
  const r2 = (n) => Math.round(n * 100) / 100 || 0; // avoid -0 and floating-point drift
  return { income: r2(income), expense: r2(expense), left: r2(income - expense) };
}

export function byCategory(list) {
  const map = new Map(S.data.categories.map((c) => [c.id, 0]));
  let none = 0;
  for (const t of list) {
    if (t.type !== 'expense') continue;
    if (t.category_id && map.has(t.category_id)) map.set(t.category_id, map.get(t.category_id) + t.amount);
    else none += t.amount;
  }
  const rows = S.data.categories.map((c) => ({ ...c, total: map.get(c.id) || 0, color: catColor(c.id) }));
  if (none > 0) rows.push({ id: null, name: 'Uncategorized', total: none, budget: 0, color: '#a3b0c2' });
  return rows;
}

// Cumulative balance at the end of each month for the last n months
export function balanceHistory(n = 12) {
  const months = Array.from({ length: n }, (_, i) => shiftMonth(thisMonth(), i - n + 1));
  const sorted = [...S.data.transactions].sort((a, b) => a.date.localeCompare(b.date));
  let bal = 0;
  let i = 0;
  return months.map((ym) => {
    while (i < sorted.length && sorted[i].date.slice(0, 7) <= ym) {
      bal += sorted[i].type === 'income' ? sorted[i].amount : -sorted[i].amount;
      i++;
    }
    const label = new Intl.DateTimeFormat('en-US', { month: 'short' }).format(new Date(`${ym}-15T12:00`)).replace('.', '');
    return { label, value: Math.round(bal * 100) / 100 };
  });
}

// Categories at or above 80% of their monthly budget
export function budgetAlerts() {
  return byCategory(txFor('month'))
    .filter((c) => c.budget > 0 && c.total / c.budget >= 0.8)
    .map((c) => ({ ...c, ratio: c.total / c.budget }));
}

// Category selector with inline "+ New category" creation
export function categoryField(selected, { allowNone = false } = {}) {
  const opts = S.data.categories.map((c) => [c.id, c.name]);
  if (allowNone) opts.unshift(['', 'Uncategorized']);
  opts.push(['__new', '+ New category']);
  return `
    <div class="field"><label for="f-cat">Category</label>
      <select class="input" id="f-cat" name="category_id">${optionList(opts, selected ?? (allowNone ? '' : opts[0]?.[0]))}</select></div>
    <div class="field" data-newcat hidden><label for="f-newcat">New category name</label>
      <input class="input" id="f-newcat" name="newcat" maxlength="60" placeholder="e.g. Gym"></div>`;
}
export function wireCategoryField(dlg) {
  const sel = dlg.querySelector('#f-cat');
  const box = dlg.querySelector('[data-newcat]');
  if (!sel || !box) return;
  const sync = () => { box.hidden = sel.value !== '__new'; };
  sel.addEventListener('change', sync);
  sync();
}
export async function resolveCategory(f) {
  if (f.category_id !== '__new') return f.category_id ? Number(f.category_id) : null;
  const name = (f.newcat || '').trim();
  if (!name) throw new Error('Enter a category name');
  const existing = S.data.categories.find((c) => c.name.toLowerCase() === name.toLowerCase());
  if (existing) return existing.id;
  const c = await mutate('POST', '/api/categories', { name });
  return c.id;
}

export function txModal(type) {
  const isIncome = type === 'income';
  const cur = currencyCode();
  openModal({
    title: isIncome ? 'Add income' : 'Add expense',
    fields: `
      <div class="form-grid">
        <div class="field"><label for="f-amount">Amount (${esc(cur)})</label><input class="input num" id="f-amount" name="amount" type="number" min="0.01" step="0.01" inputmode="decimal" required></div>
        <div class="field"><label for="f-date">Date</label><input class="input" id="f-date" name="date" type="date" value="${today()}" required></div>
        ${isIncome ? '' : `<div class="full form-grid" style="grid-template-columns:1fr">${categoryField(null)}</div>`}
        <div class="field full"><label for="f-note">${isIncome ? 'Source' : 'Note'}</label><input class="input" id="f-note" name="note" maxlength="200" placeholder="${isIncome ? 'e.g. Client retainer' : 'e.g. Trader Joe\'s'}"></div>
      </div>`,
    onOpen: wireCategoryField,
    onSubmit: async (f) => {
      const amount = Number(f.amount);
      if (!(amount > 0)) throw new Error('Amount must be greater than 0');
      const category_id = isIncome ? null : await resolveCategory(f);
      await mutate('POST', '/api/transactions', { type, amount, date: f.date, note: f.note, category_id });
    },
  });
}

export const signed = (t) => `${t.type === 'income' ? '+' : '−'}`;
export const txLabel = (t) => esc(t.note || (t.type === 'income' ? 'Income' : catName(t.category_id)));
