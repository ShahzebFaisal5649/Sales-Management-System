// Formatting and small building blocks used by every page.
import { h } from './ui.js';

export const money = paisa => `Rs ${(paisa / 100).toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const plain = paisa => (paisa / 100).toFixed(2);
export const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
export const daysAgo = n => { const d = new Date(`${today()}T12:00:00`); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };
export const age = date => Math.max(0, Math.round((Date.parse(today()) - Date.parse(date)) / 86400000));
export const num = v => h('span', { class: 'num' }, v);
export const tidy = v => String(v ?? '').trim().replace(/\s+/g, ' ');
export const whole = (v, what) => { if (!/^\d{1,9}$/.test(String(v).trim())) throw new Error(`${what} must be a whole number.`); return Number(v); };
export const sum = (list, key) => list.reduce((a, x) => a + x[key], 0);

export function table(headings, rows, empty, caption) {
  if (!rows.length) return h('div', { class: 'empty' }, empty);
  return h('div', { class: 'table', tabindex: '0', role: 'region', 'aria-label': caption || 'Table' }, h('table', {},
    h('thead', {}, h('tr', {}, headings.map(x => h('th', { class: x.startsWith('>') ? 'r' : null }, x.replace('>', ''))))),
    h('tbody', {}, rows.map(r => h('tr', {}, r.map((c, i) => h('td', { class: headings[i].startsWith('>') ? 'r' : null, 'data-th': headings[i].replace('>', '') }, c)))))));
}
export const head = (title, sub, ...actions) => h('div', { class: 'head' }, h('div', {}, h('h1', {}, title), sub && h('p', { class: 'muted' }, sub)), h('div', { class: 'row' }, actions));
export const card = (title, ...content) => h('section', { class: 'card' }, title && h('h2', {}, title), content);
export const figures = list => h('div', { class: 'figures' }, list.map(([v, l, tone]) => h('div', { class: `figure ${tone || ''}` }, h('b', { 'data-count': v }, v), h('span', {}, l))));
export const statusTag = s => s.cancelled ? h('span', { class: 'tag bad' }, 'Cancelled') : s.due === 0 ? h('span', { class: 'tag' }, s.total === 0 ? 'Returned' : 'Paid')
  : h('span', { class: 'tag warn' }, s.paid ? 'Part paid' : 'Unpaid');
export const customerName = (state, id) => state.customers.find(c => c.id === id)?.name || id;
export const itemName = (state, sku) => state.items.find(i => i.sku === sku)?.description || `${sku} (removed)`;

export function download(name, text) {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/plain' })), download: name });
  a.click();
  URL.revokeObjectURL(a.href);
}
// Spreadsheet programs run cells starting with = + - @ as formulas, so those are quoted off.
export const csv = rows => rows.map(r => r.map(c => { const s = String(c); return `"${(/^[=+\-@\t]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; }).join(',')).join('\r\n');

// Reads spreadsheet CSV, including quoted cells.
export function parseCsv(text) {
  const rows = [[]];
  let cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === ',') { rows.at(-1).push(cell); cell = ''; }
    else if (c === '\n') { rows.at(-1).push(cell); cell = ''; rows.push([]); }
    else if (c !== '\r') cell += c;
  }
  rows.at(-1).push(cell);
  return rows.filter(r => r.some(x => x.trim()));
}

// What customers still owe, by how old the invoice is.
export function ageing(state) {
  const by = new Map();
  for (const s of state.sales) {
    if (!s.due) continue;
    const row = by.get(s.customer) || { id: s.customer, current: 0, month: 0, older: 0, total: 0, oldest: 0 };
    const days = age(s.date);
    row[days <= 30 ? 'current' : days <= 60 ? 'month' : 'older'] += s.due;
    row.total += s.due;
    row.oldest = Math.max(row.oldest, days);
    by.set(s.customer, row);
  }
  return [...by.values()].sort((a, b) => b.oldest - a.oldest || b.total - a.total);
}

// Money that moved on one day: payments in, refunds and expenses out.
export function dayBook(state, date) {
  const rows = [
    ...state.payments.filter(p => p.date === date).map(p => ({ text: `Payment on invoice ${p.sale}, ${customerName(state, state.sales.find(s => s.id === p.sale)?.customer)}`, in: p.amount, out: 0, sale: p.sale })),
    ...state.returns.filter(r => r.date === date && r.refund).map(r => ({ text: `Refund on invoice ${r.sale}`, in: 0, out: r.refund, sale: r.sale })),
    ...state.expenses.filter(e => e.date === date).map(e => ({ text: e.description, in: 0, out: e.amount, expense: e.id })),
  ];
  return { rows, in: sum(rows, 'in'), out: sum(rows, 'out') };
}
