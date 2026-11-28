// Finance page: monthly balance, transactions, category donut, 12-month trend, goals, and recurring rules.
import { S, mutate, esc, icon, money, fmtDate, monthName, thisMonth, openModal, confirmModal, optionList, currencyCode } from '../core.js';
import { donut, areaChart } from '../charts.js';
import {
  txFor, totals, byCategory, balanceHistory, catIcon, catColor, catName, txModal, txLabel,
  categoryField, wireCategoryField, resolveCategory,
} from '../finance-data.js';

let period = 'month';
let showAll = false;
const PERIODS = [['month', 'This month'], ['prev', 'Last month'], ['all', 'All time']];

function txRow(t) {
  const inc = t.type === 'income';
  const cat = S.data.categories.find((c) => c.id === t.category_id);
  return `
  <div class="row" data-tx="${t.id}">
    <span class="tx-icon" style="color:${inc ? 'var(--good)' : catColor(t.category_id)}">${icon(inc ? 'arrow-down-left' : catIcon(cat?.name))}</span>
    <div class="grow">
      <div class="title">${txLabel(t)}</div>
      <div class="meta">${inc ? 'Income' : (t.note ? esc(catName(t.category_id)) : 'Expense')}${t.recurring_id ? ` ${icon('repeat')}` : ''}</div>
    </div>
    <div style="text-align:right">
      <div class="amount num ${inc ? 'good' : ''}">${inc ? '+' : '−'}${money(t.amount)}</div>
      <div class="meta" style="justify-content:flex-end">${fmtDate(t.date)}</div>
    </div>
    <div class="row-actions"><button class="icon-btn danger" data-act="del-tx" title="Delete">${icon('trash')}</button></div>
  </div>`;
}

function catBlock(c, showBudget) {
  const ratio = c.budget > 0 ? c.total / c.budget : 0;
  const cls = ratio >= 1 ? 'bad' : ratio >= 0.8 ? 'warn' : '';
  return `
  <button class="cat" data-cat="${c.id ?? ''}" style="background:none;border:0;text-align:left;cursor:${c.id ? 'pointer' : 'default'};padding:0" title="${c.id ? 'Set monthly budget' : ''}">
    <span class="tx-icon" style="color:${c.color}">${icon(catIcon(c.name))}</span>
    <div style="flex:1;min-width:0">
      <div class="name">${esc(c.name)}</div>
      <div class="val num">${money(c.total)}</div>
      ${showBudget && c.budget > 0 ? `<div class="bar ${cls}" style="margin-top:6px"><span style="width:${Math.min(100, ratio * 100)}%"></span></div><div class="meta faint" style="font-size:11.5px;margin-top:3px">of ${money(c.budget)}</div>` : ''}
    </div>
  </button>`;
}

function goalsCard() {
  const goals = S.data.goals;
  return `
  <div class="card">
    <div class="card-head"><h2>Savings goals</h2><button class="btn btn-sm" data-act="new-goal">${icon('plus')}Goal</button></div>
    ${goals.length ? goals.map((g) => {
      const r = g.target > 0 ? Math.min(1, g.saved / g.target) : 0;
      return `
      <div class="row" data-goal="${g.id}" style="flex-wrap:wrap">
        <div class="grow">
          <div class="title">${esc(g.name)}</div>
          <div class="meta num">${money(g.saved)} of ${money(g.target)} · ${Math.round(r * 100)}%</div>
          <div class="bar ${r >= 1 ? 'good' : ''}" style="margin-top:8px"><span style="width:${r * 100}%"></span></div>
        </div>
        <div class="row-actions">
          <button class="icon-btn play" data-act="goal-add" title="Add funds">${icon('plus-circle')}</button>
          <button class="icon-btn danger" data-act="goal-del" title="Delete">${icon('trash')}</button>
        </div>
      </div>`;
    }).join('') : `<div class="empty">${icon('piggy-bank')}No savings goals yet.</div>`}
  </div>`;
}

function recurringCard() {
  const list = S.data.recurring;
  return `
  <div class="card">
    <div class="card-head"><h2>Monthly recurring</h2><button class="btn btn-sm" data-act="new-rec">${icon('plus')}Recurring</button></div>
    ${list.length ? list.map((r) => `
      <div class="row" data-rec="${r.id}">
        <span class="tx-icon" style="color:${r.type === 'income' ? 'var(--good)' : catColor(r.category_id)}">${icon(r.type === 'income' ? 'arrow-down-left' : catIcon(catName(r.category_id)))}</span>
        <div class="grow"><div class="title">${esc(r.note || catName(r.category_id))}</div><div class="meta">Every month on day ${Number(r.day)}</div></div>
        <div class="amount num ${r.type === 'income' ? 'good' : ''}">${r.type === 'income' ? '+' : '−'}${money(r.amount)}</div>
        <div class="row-actions"><button class="icon-btn danger" data-act="rec-del" title="Delete">${icon('trash')}</button></div>
      </div>`).join('') : `<div class="empty">${icon('repeat')}Rent, subscriptions, retainers — add them once and they post automatically every month.</div>`}
  </div>`;
}

export function render() {
  const month = totals(txFor('month'));
  const list = txFor(period);
  const cats = byCategory(list).filter((c) => c.total > 0 || (period === 'month' && c.budget > 0) || c.id);
  const spent = totals(list).expense;
  const hist = balanceHistory(12);
  const prev = hist.at(-2)?.value || 0;
  const cur = hist.at(-1)?.value || 0;
  const change = prev !== 0 ? ((cur - prev) / Math.abs(prev)) * 100 : null;
  const recent = S.data.transactions.slice(0, showAll ? 200 : 8);

  return `
  <div class="page-head">
    <div><h1>Finance</h1><div class="sub">${esc(monthName(thisMonth()))}</div></div>
    <div class="actions">
      <button class="btn" data-act="income">${icon('arrow-down-left')}Income</button>
      <button class="btn btn-primary" data-act="expense">${icon('plus')}Expense</button>
    </div>
  </div>
  <div class="grid split">
    <div class="stack">
      <div class="card hero-card stat">
        <div class="label">${icon('wallet')}Left this month</div>
        <div class="value num ${month.left < 0 ? 'bad' : ''}" style="font-size:38px">${money(month.left)}</div>
        <div class="grid" style="grid-template-columns:1fr 1fr;margin-top:18px">
          <div><div class="muted" style="font-size:12.5px">Income</div><div class="num good" style="font-weight:700;font-size:17px">+${money(month.income)}</div></div>
          <div><div class="muted" style="font-size:12.5px">Expenses</div><div class="num" style="font-weight:700;font-size:17px">−${money(month.expense)}</div></div>
        </div>
      </div>
      <div class="card">
        <div class="card-head"><h2>Recent transactions</h2>
          ${S.data.transactions.length > 8 ? `<button class="btn btn-ghost btn-sm" data-act="toggle-all">${showAll ? 'Show less' : 'Show all'}</button>` : ''}</div>
        <div class="list">${recent.length ? recent.map(txRow).join('') : `<div class="empty">${icon('receipt')}No transactions yet. Add your first income or expense above.</div>`}</div>
      </div>
    </div>
    <div class="stack">
      <div class="card">
        <div class="card-head"><h2>Spending by category</h2>
          <div class="seg">${PERIODS.map(([k, l]) => `<button data-period="${k}" class="${period === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
        <div class="donut-wrap">
          <div class="cat-grid">${cats.map((c) => catBlock(c, period === 'month')).join('')}</div>
          ${donut(cats.map((c) => ({ value: c.total, color: c.color })), 'Spent', money(spent))}
        </div>
      </div>
      <div class="card">
        <div class="card-head"><h2>Balance history ${change !== null ? `<span class="chip ${change >= 0 ? 'good' : 'bad'}" style="margin-left:6px">${icon(change >= 0 ? 'trend-up' : 'trend-down')}${Math.abs(change).toFixed(1)}%</span>` : ''}</h2>
          <span class="muted num">${money(cur)}</span></div>
        ${areaChart(hist)}
      </div>
      ${goalsCard()}${recurringCard()}
    </div>
  </div>`;
}

function budgetModal(c) {
  const cur = currencyCode();
  openModal({
    title: `Monthly budget: ${c.name}`,
    fields: `<div class="field"><label for="f-b">Budget (${esc(cur)}, 0 = no limit)</label><input class="input num" id="f-b" name="budget" type="number" min="0" step="1" value="${Number(c.budget) || ''}"></div>`,
    onSubmit: (f) => mutate('PATCH', `/api/categories/${c.id}`, { budget: Number(f.budget) || 0 }),
  });
}

function goalModal() {
  const cur = currencyCode();
  openModal({
    title: 'New savings goal',
    fields: `<div class="form-grid">
      <div class="field full"><label for="f-gn">Goal name</label><input class="input" id="f-gn" name="name" maxlength="80" placeholder="e.g. New laptop"></div>
      <div class="field"><label for="f-gt">Target (${esc(cur)})</label><input class="input num" id="f-gt" name="target" type="number" min="1" step="1"></div>
      <div class="field"><label for="f-gs">Saved so far</label><input class="input num" id="f-gs" name="saved" type="number" min="0" step="1" value="0"></div></div>`,
    onSubmit: (f) => {
      if (!f.name.trim() || !(Number(f.target) > 0)) throw new Error('Enter a goal name and a target above 0');
      return mutate('POST', '/api/goals', { name: f.name, target: Number(f.target), saved: Number(f.saved) || 0 });
    },
  });
}

function goalAddModal(g) {
  openModal({
    title: `Update "${g.name}"`,
    fields: `<div class="field"><label for="f-ga">Amount (use a negative value to subtract)</label><input class="input num" id="f-ga" name="amount" type="number" step="1"></div>`,
    submit: 'Add',
    onSubmit: (f) => {
      const a = Number(f.amount);
      if (!a) throw new Error('Enter a non-zero amount');
      return mutate('PATCH', `/api/goals/${g.id}`, { saved: Math.max(0, g.saved + a) });
    },
  });
}

function recurringModal() {
  const cur = currencyCode();
  openModal({
    title: 'New recurring transaction',
    fields: `<div class="form-grid">
      <div class="field"><label for="f-rt">Type</label><select class="input" id="f-rt" name="type">${optionList([['expense', 'Expense'], ['income', 'Income']], 'expense')}</select></div>
      <div class="field"><label for="f-ra">Amount (${esc(cur)})</label><input class="input num" id="f-ra" name="amount" type="number" min="0.01" step="0.01"></div>
      ${categoryField(null, { allowNone: true })}
      <div class="field"><label for="f-rd">Day of month</label><input class="input num" id="f-rd" name="day" type="number" min="1" max="31" value="1"></div>
      <div class="field"><label for="f-rn">Description</label><input class="input" id="f-rn" name="note" maxlength="200" placeholder="e.g. Apartment rent"></div></div>`,
    onOpen: wireCategoryField,
    onSubmit: async (f) => {
      const amount = Number(f.amount);
      const day = Math.round(Number(f.day));
      if (!(amount > 0)) throw new Error('Amount must be greater than 0');
      if (!(day >= 1 && day <= 31)) throw new Error('Day of month must be between 1 and 31');
      const category_id = f.type === 'income' ? null : await resolveCategory(f);
      await mutate('POST', '/api/recurring', { type: f.type, amount, day, note: f.note, category_id });
    },
  });
}

export function bind(root) {
  root.addEventListener('click', async (e) => {
    const p = e.target.closest('[data-period]');
    if (p) { period = p.dataset.period; return S.rerender(); }
    const cat = e.target.closest('[data-cat]');
    if (cat && cat.dataset.cat) return budgetModal(S.data.categories.find((c) => c.id === Number(cat.dataset.cat)));
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (!a) return;
    const id = (attr) => Number(e.target.closest(`[data-${attr}]`)?.dataset[attr]);
    if (a === 'income' || a === 'expense') return txModal(a);
    if (a === 'toggle-all') { showAll = !showAll; return S.rerender(); }
    if (a === 'new-goal') return goalModal();
    if (a === 'new-rec') return recurringModal();
    if (a === 'goal-add') return goalAddModal(S.data.goals.find((g) => g.id === id('goal')));
    if (a === 'del-tx' && await confirmModal('Delete transaction?', 'This action cannot be undone.')) return mutate('DELETE', `/api/transactions/${id('tx')}`);
    if (a === 'goal-del' && await confirmModal('Delete savings goal?', 'Saved progress for this goal will be removed.')) return mutate('DELETE', `/api/goals/${id('goal')}`);
    if (a === 'rec-del' && await confirmModal('Delete recurring rule?', 'Transactions already generated will stay in your history.')) return mutate('DELETE', `/api/recurring/${id('rec')}`);
  });
}
