// The back office: landing page, purchasing, customers, day book, reports and settings.
import { h, field, form, modal, toast } from './ui.js';
import { age, ageing, card, csv, customerName, dayBook, daysAgo, download, figures, head, itemName, money, num, plain, sum, table, tidy, today, whole } from './common.js';
import { invoiceDialog } from './views.js';
import { counterScene } from './three/hero.js';

export function home(ctx) {
  const scene = counterScene();
  ctx.onLeave(scene.destroy);
  const fresh = !ctx.state.items.length;
  const jump = id => () => document.getElementById(id).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  const section = (id, title, text, href, link, points) => h('article', { id, class: 'chapter reveal' },
    h('div', {}, h('h2', {}, title), h('p', {}, text), h('a', { class: 'btn', href }, link)),
    h('ul', {}, points.map(p => h('li', {}, p))));
  return [
    h('section', { class: 'hero' },
      h('div', { class: 'hero-words' },
        h('h1', {}, 'The shop ledger that adds itself up'),
        h('p', {}, 'Ring up sales, keep stock and credit straight, order from suppliers and close the day, from one page. No account needed to start.'),
        h('div', { class: 'row' }, h('a', { class: 'btn primary big', href: fresh ? '#overview' : '#new' }, fresh ? 'Set up your shop' : 'New sale'),
          fresh ? h('button', { class: 'btn big', onclick: () => { ctx.addExample(); location.hash = 'overview'; } }, 'Add example data') : h('a', { class: 'btn big', href: '#overview' }, 'Open the overview')),
        h('nav', { class: 'jump', 'aria-label': 'On this page' }, h('button', { type: 'button', onclick: jump('at-counter') }, 'At the counter'), h('button', { type: 'button', onclick: jump('in-stockroom') }, 'Stock and suppliers'), h('button', { type: 'button', onclick: jump('in-books') }, 'Money and books'))),
      scene.element),
    section('at-counter', 'At the counter', 'Scan or pick products, choose the customer and take what they pay. The rest goes on their account, within their limit.', '#new', 'Open the counter', [
      'Barcode scanners work: type the code, press Enter', 'Silver, Gold and Platinum discounts applied for you', 'Till receipts and A4 invoices', 'Returns with credit notes, stock put back and refunds worked out']),
    section('in-stockroom', 'Stock and suppliers', 'See the shelves, know what is running out and turn it into a purchase order.', '#purchases', 'Open purchasing', [
      'Reorder levels on every product', 'Purchase orders built from what is low', 'Receiving an order updates stock and average cost', 'Bring products in from a spreadsheet']),
    section('in-books', 'Money and books', 'Every payment, refund and expense lands in the day book, and overdue money is easy to chase.', '#money', 'Open the day book', [
      'Daily cash in and out', 'Money owed by age: up to 30, 31 to 60, over 60 days', 'Gross profit where costs are known', 'Backup to a file, or an account to use another computer']),
    h('p', { class: 'muted small credits' }, '3D models, textures and lighting from Poly Haven (CC0). Sales Desk records payments you receive; it does not take card payments.'),
  ];
}

// ---------------------------------------------------------------- purchasing

function orderDialog(ctx, supplier) {
  const { state, store } = ctx;
  const theirs = state.items.filter(i => i.supplier === supplier || !i.supplier);
  // Suggest enough to reach three times the reorder level.
  const suggest = i => (i.supplier === supplier && i.stock <= i.reorderAt ? Math.max(1, i.reorderAt * 3 - i.stock) : 0);
  const rows = theirs.sort((a, b) => suggest(b) - suggest(a)).map(i => ({ i,
    qty: h('input', { class: 'qty', inputmode: 'numeric', value: suggest(i) ? String(suggest(i)) : '', 'aria-label': `Units of ${i.description}` }),
    cost: h('input', { class: 'qty', inputmode: 'decimal', value: i.cost ? plain(i.cost) : '', 'aria-label': `Unit cost of ${i.description}` }) }));
  const d = modal(`Purchase order to ${supplier}`,
    theirs.length ? h('p', { class: 'muted' }, 'Low products from this supplier are filled in. Leave a quantity empty to skip it.') : h('p', {}, 'Add products first, or set this supplier on them.'),
    form([table(['Product', '>In stock', 'Order', 'Unit cost (Rs)'], rows.map(r => [r.i.description, String(r.i.stock), r.qty, r.cost]), 'No products to order.')], 'Create order', () => {
      const lines = rows.filter(r => r.qty.value.trim() && r.qty.value.trim() !== '0').map(r => `${r.i.sku},${whole(r.qty.value, `Units of ${r.i.description}`)},${r.cost.value.trim()}`);
      if (!lines.length) throw new Error('Enter a quantity for at least one product.');
      const id = store.act('order', supplier, lines.join('\n'), today());
      d.close(); ctx.render(); toast(`Order ${id} created.`);
    }));
  d.classList.add('wide');
}

function purchaseView(ctx, p) {
  const { state, store } = ctx;
  const done = (method, message, ...args) => () => {
    try { store.act(method, p.id, ...args); d.close(); ctx.render(); toast(message); } catch (e) { toast(e.message, 'bad'); }
  };
  const supplier = state.suppliers.find(s => s.name === p.supplier);
  const d = modal(`Purchase order ${p.id}`,
    h('div', { class: 'invoice-head' }, h('div', {}, h('b', {}, p.supplier), h('div', { class: 'muted' }, supplier?.phone || '')),
      h('div', {}, h('div', {}, p.date), h('span', { class: `tag ${p.status === 'open' ? 'warn' : p.status === 'cancelled' ? 'bad' : ''}` }, p.status === 'received' ? `Received ${p.received}` : p.status))),
    table(['Item', '>Qty', '>Unit cost', '>Amount'], p.lines.map(l => [itemName(state, l.sku), String(l.quantity), num(money(l.unitCost)), num(money(l.unitCost * l.quantity))]), ''),
    h('div', { class: 'totals' }, h('div', { class: 'grand' }, h('span', {}, 'Order total'), num(money(p.total)))),
    h('div', { class: 'row no-print actions' },
      p.status === 'open' ? h('button', { class: 'btn primary', onclick: done('receive', 'Goods received into stock.', today()) }, 'Receive goods') : null,
      h('button', { class: 'btn', onclick: () => print() }, 'Print or save PDF'),
      p.status === 'open' ? h('button', { class: 'btn danger', onclick: done('cancelOrder', 'Order cancelled.') }, 'Cancel order') : null));
  d.classList.add('wide');
}

export function purchases(ctx) {
  const { state, store } = ctx;
  const addSupplier = () => {
    const d = modal('Add a supplier', form([
      field('Name', { name: 'name', required: true, maxlength: '60' }), field('Phone', { name: 'phone', type: 'tel', required: true, maxlength: '60' }),
    ], 'Add supplier', v => { store.act('addSupplier', tidy(v.name), tidy(v.phone)); d.close(); ctx.render(); }));
  };
  const low = state.items.filter(i => i.stock <= i.reorderAt);
  const onOrder = new Set(state.purchases.filter(p => p.status === 'open').flatMap(p => p.lines.map(l => l.sku)));
  const waiting = low.filter(i => !onOrder.has(i.sku));
  return [head('Purchases', 'Suppliers, orders and goods coming in.', h('button', { class: 'btn primary', onclick: addSupplier }, 'Add supplier')),
    waiting.length ? h('div', { class: 'note' }, `${waiting.length} low ${waiting.length === 1 ? 'product is' : 'products are'} not on order yet: ${waiting.slice(0, 4).map(i => i.description).join(', ')}${waiting.length > 4 ? ' and more' : ''}.`) : null,
    card('Suppliers', table(['Supplier', 'Phone', '>Products', ''], state.suppliers.map(s => [s.name, s.phone, String(state.items.filter(i => i.supplier === s.name).length),
      h('div', { class: 'row end' }, h('button', { class: 'btn small', onclick: () => orderDialog(ctx, s.name) }, 'New order'),
        h('button', { class: 'btn small danger', onclick: () => { try { store.act('removeSupplier', s.name); ctx.render(); toast('Supplier removed.'); } catch (e) { toast(e.message, 'bad'); } } }, 'Remove'))]), 'No suppliers yet. Add one to create purchase orders.')),
    card('Purchase orders', table(['Order', 'Date', 'Supplier', '>Total', 'Status'], [...state.purchases].reverse().map(p => [
      h('button', { class: 'btn small', onclick: () => purchaseView(ctx, p) }, `PO ${p.id}`), p.date, p.supplier, num(money(p.total)),
      h('span', { class: `tag ${p.status === 'open' ? 'warn' : p.status === 'cancelled' ? 'bad' : ''}` }, p.status)]), 'No orders yet.'))];
}

// ---------------------------------------------------------------- customers

function customerDialog(ctx, c) {
  const d = modal(c ? 'Edit customer' : 'Add a customer', form([
    field('Customer ID (your own reference or account number)', { name: 'id', required: true, maxlength: '60', value: c?.id || '', readonly: c ? 'readonly' : null }),
    field('Name', { name: 'name', required: true, maxlength: '60', value: c?.name || '' }),
    field('Phone', { name: 'phone', required: true, maxlength: '60', type: 'tel', value: c?.phone || '' }),
    field('Status', { name: 'status', value: c?.status || 'Silver', options: Object.entries(ctx.state.tiers).map(([k, t]) => [k, `${k}: ${t.discountPercent}% off, credit ${money(t.creditLimit)}`]) }),
  ], c ? 'Save changes' : 'Add customer', v => {
    ctx.store.act(c ? 'updateCustomer' : 'addCustomer', tidy(v.id), tidy(v.name), tidy(v.phone), v.status);
    d.close();
    ctx.render();
  }, c ? h('button', { type: 'button', class: 'btn danger', onclick: () => {
    try { ctx.store.act('removeCustomer', c.id); d.close(); ctx.render(); } catch (e) { toast(e.message, 'bad'); }
  } }, 'Remove') : null));
}

function statement(ctx, c) {
  const { state } = ctx;
  const sales = state.sales.filter(s => s.customer === c.id && !s.cancelled), owing = sales.filter(s => s.due);
  const reminder = `Dear ${c.name},\nOur records show ${money(c.owed)} outstanding on your account:\n${owing.map(s => `Invoice ${s.id} of ${s.date}: ${money(s.due)}`).join('\n')}\nPlease arrange payment when you can. Thank you.`;
  const d = modal(`Statement: ${c.name}`, h('p', { class: 'muted' }, `${c.phone}, ${c.status}. Owes ${money(c.owed)} at ${today()}.`),
    table(['Invoice', 'Date', '>Total', '>Paid', '>Due'], sales.map(s => [h('button', { class: 'btn link', onclick: () => { d.close(); invoiceDialog(ctx, s.id); } }, `#${s.id}`), s.date, num(money(s.total)), num(money(s.paid)), num(money(s.due))]), 'No sales yet.'),
    h('div', { class: 'row no-print actions' }, h('button', { class: 'btn', onclick: () => print() }, 'Print or save PDF'),
      c.owed ? h('button', { class: 'btn', onclick: () => navigator.clipboard.writeText(reminder).then(() => toast('Reminder copied. Paste it into a message or email.'), () => toast('The browser would not copy it.', 'bad')) }, 'Copy payment reminder') : null));
  d.classList.add('wide');
}

export function customers(ctx) {
  const { state } = ctx, out = h('div');
  const search = h('input', { type: 'search', placeholder: 'Search by name, ID or phone', 'aria-label': 'Search customers', oninput: () => draw() });
  const draw = () => {
    const q = search.value.toLowerCase();
    out.replaceChildren(table(['Name', 'Phone', 'Status', '>Owes', ''], state.customers.filter(c => `${c.name} ${c.id} ${c.phone}`.toLowerCase().includes(q)).map(c => {
      const used = c.owed / (state.tiers[c.status].creditLimit || 1);
      return [c.name, c.phone, h('span', { class: 'tag' }, c.status),
        h('span', {}, num(money(c.owed)), h('span', { class: `meter ${used > 0.8 ? 'high' : ''}`, title: `${Math.round(used * 100)}% of the credit limit` }, h('i', { style: `width:${Math.min(100, used * 100)}%` }))),
        h('div', { class: 'row end' }, h('button', { class: 'btn small', onclick: () => statement(ctx, c) }, 'Statement'), h('button', { class: 'btn small', onclick: () => customerDialog(ctx, c) }, 'Edit'))];
    }), state.customers.length ? 'No customer matches.' : 'No customers yet.'));
  };
  draw();
  const rows = ageing(state);
  return [head('Customers', 'Accounts, credit used and what is overdue.', h('button', { class: 'btn primary', onclick: () => customerDialog(ctx) }, 'Add customer')),
    card(null, h('div', { class: 'toolbar' }, search), out),
    card('Money owed, by age of invoice', table(['Customer', '>0 to 30 days', '>31 to 60', '>Over 60', '>Total', ''], rows.map(r => [
      customerName(state, r.id), num(money(r.current)), num(money(r.month)), h('span', { class: `num ${r.older ? 'red' : ''}` }, money(r.older)), num(money(r.total)),
      h('button', { class: 'btn small', onclick: () => statement(ctx, state.customers.find(c => c.id === r.id)) }, 'Chase')]), 'Nobody owes you anything.'))];
}

// ---------------------------------------------------------------- day book

export function moneyPage(ctx) {
  const { state, store } = ctx;
  const date = h('input', { type: 'date', value: ctx.memory.day || today(), max: today(), 'aria-label': 'Day', onchange: () => draw() });
  const out = h('div');
  let book;
  const draw = () => {
    ctx.memory.day = date.value || today();
    book = dayBook(state, ctx.memory.day);
    out.replaceChildren(
      figures([[money(book.in), 'received'], [money(book.out), 'paid out', book.out ? 'red' : ''], [money(book.in - book.out), 'net for the day', book.in < book.out ? 'red' : '']]),
      card('Entries', table(['Entry', '>In', '>Out', ''], book.rows.map(r => [r.text, r.in ? num(money(r.in)) : '', r.out ? h('span', { class: 'num red' }, money(r.out)) : '',
        r.expense ? h('button', { class: 'btn small', onclick: () => { store.act('removeExpense', r.expense); ctx.render(); } }, 'Remove') : h('button', { class: 'btn small', onclick: () => invoiceDialog(ctx, r.sale) }, 'Open')]), 'Nothing moved on this day.')));
  };
  draw();
  return [head('Day book', 'Cash received, refunds and expenses, one day at a time.',
    h('button', { class: 'btn', onclick: () => book.rows.length ? download(`day-book-${ctx.memory.day}.csv`, csv([['Date', 'Entry', 'In', 'Out'], ...book.rows.map(r => [ctx.memory.day, r.text, plain(r.in), plain(r.out)])])) : toast('Nothing to export for this day.') }, 'Export CSV')),
    h('div', { class: 'two' }, h('div', {}, h('label', { class: 'field day' }, h('span', {}, 'Day'), date), out),
      card('Record an expense', form([
        field('What was it for?', { name: 'description', required: true, maxlength: '60', placeholder: 'Delivery fare' }),
        field('Amount (Rs)', { name: 'amount', required: true, inputmode: 'decimal' }),
      ], 'Add expense', v => { store.act('addExpense', ctx.memory.day, tidy(v.description), v.amount.trim()); ctx.render(); toast('Expense recorded.'); })))];
}

// ---------------------------------------------------------------- reports

export function reports(ctx) {
  const { state, store } = ctx;
  const start = h('input', { type: 'date', 'aria-label': 'From date', value: daysAgo(29), onchange: () => draw() });
  const end = h('input', { type: 'date', 'aria-label': 'To date', value: today(), onchange: () => draw() });
  const out = h('div');
  let inRange = [];
  const draw = () => {
    inRange = state.sales.filter(s => !s.cancelled && s.date >= start.value && s.date <= end.value);
    const spent = sum(state.expenses.filter(e => e.date >= start.value && e.date <= end.value), 'amount');
    const profit = sum(inRange, 'profit');
    const unknown = inRange.some(s => s.lines.some(l => !l.unitCost && l.quantity > l.returned));
    const units = new Map();
    for (const s of inRange) for (const l of s.lines) {
      const row = units.get(l.sku) || { n: 0, value: 0 };
      const value = l.unitPrice * (l.quantity - l.returned);
      row.n += l.quantity - l.returned;
      row.value += value - Math.floor((value * s.discountPercent + 50) / 100);
      units.set(l.sku, row);
    }
    const best = [...units].filter(([, r]) => r.n).sort((a, b) => b[1].value - a[1].value).slice(0, 8), top = best[0]?.[1].value || 1;
    out.replaceChildren(
      figures([[money(sum(inRange, 'total')), `revenue from ${inRange.length} sales`], [money(profit), 'gross profit'], [money(spent), 'expenses'], [money(profit - spent), 'profit after expenses', profit < spent ? 'red' : '']]),
      unknown ? h('p', { class: 'note' }, 'Some lines have no cost price, so they add nothing to profit. Set costs under Stock or receive goods through a purchase order.') : h('span'),
      card('Best sellers in this period', table(['Product', '>Units', '>Revenue', 'Share'], best.map(([sku, r]) => [itemName(state, sku), String(r.n), num(money(r.value)),
        h('span', { class: 'meter wide' }, h('i', { style: `width:${(r.value / top) * 100}%` }))]), 'No sales in this period.')));
  };
  draw();
  return [head('Reports', 'Revenue, profit and best sellers for any period.', h('button', { class: 'btn', onclick: () => {
    if (!inRange.length) return toast('No sales in this period to export.');
    download(`sales-${start.value}-to-${end.value}.csv`, csv([['Invoice', 'Date', 'Customer', 'Total', 'Paid', 'Due', 'Gross profit'],
      ...inRange.map(s => [s.id, s.date, customerName(state, s.customer), plain(s.total), plain(s.paid), plain(s.due), plain(s.profit)])]));
  } }, 'Export CSV')),
    h('div', { class: 'card range' }, h('label', { class: 'field' }, h('span', {}, 'From'), start), h('label', { class: 'field' }, h('span', {}, 'To'), end)), out,
    h('details', { class: 'card' }, h('summary', {}, 'Plain text summary of everything'), h('pre', {}, store.shop.report()))];
}

// ---------------------------------------------------------------- settings

export function settings(ctx) {
  const { state, store } = ctx;
  const file = h('input', { type: 'file', accept: '.json', hidden: true, async onchange() {
    const f = file.files[0];
    file.value = '';
    if (!f) return;
    let data;
    try { data = JSON.parse(await f.text()); } catch { return toast('That is not a Sales Desk backup.', 'bad'); }
    if (!data || typeof data['items.csv'] !== 'string') return toast('That is not a Sales Desk backup.', 'bad');
    const d = modal('Restore this backup?', h('p', {}, 'Everything in the shop now will be replaced.'), h('button', { class: 'btn primary', onclick: () => {
      try { store.replace(data); d.close(); ctx.render(); toast('Backup restored.'); } catch (e) { d.close(); toast(e.message, 'bad'); }
    } }, 'Restore'));
  } });
  return [head('Settings'),
    card('Customer statuses', h('p', { class: 'muted' }, 'The discount applies to new sales. The credit limit is the most a customer may owe at once.'),
      h('div', { class: 'three' }, ['Silver', 'Gold', 'Platinum'].map(name => { const t = state.tiers[name]; return h('div', {}, h('h3', {}, name), form([
        field('Discount %', { name: 'percent', inputmode: 'numeric', required: true, value: String(t.discountPercent) }),
        field('Credit limit (Rs)', { name: 'limit', inputmode: 'decimal', required: true, value: plain(t.creditLimit) }),
      ], `Save ${name}`, v => { store.act('setTier', name, whole(v.percent, 'Discount'), v.limit.trim()); toast(`${name} saved.`); })); }))),
    card('Backup', h('p', { class: 'muted' }, 'A backup holds your products, suppliers, orders, customers, sales, returns and expenses. Keep it somewhere safe.'),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => download(`sales-desk-${today()}.json`, JSON.stringify(store.shop.dump())) }, 'Download backup'),
        h('button', { class: 'btn', onclick: () => file.click() }, 'Restore from backup'), file,
        h('button', { class: 'btn danger', onclick: () => {
          const d = modal('Erase the shop?', h('p', {}, 'Every product, supplier, order, customer, sale and expense will be removed. Download a backup first if you may want them.'),
            h('button', { class: 'btn danger', onclick: () => { store.replace({}); d.close(); ctx.render(); } }, 'Erase everything'));
        } }, 'Erase everything')))];
}
