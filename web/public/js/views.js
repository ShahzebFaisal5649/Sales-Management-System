import { h, field, form, modal, toast } from './ui.js';
import { stockroom } from './room.js';

export const money = paisa => `Rs ${(paisa / 100).toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const plain = paisa => (paisa / 100).toFixed(2);
export const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const num = v => h('span', { class: 'num' }, v);
const tidy = v => String(v ?? '').trim().replace(/\s+/g, ' ');
const whole = (v, what) => { if (!/^\d{1,9}$/.test(String(v).trim())) throw new Error(`${what} must be a whole number.`); return Number(v); };

function table(headings, rows, empty) {
  if (!rows.length) return h('div', { class: 'empty' }, empty);
  return h('div', { class: 'table' }, h('table', {},
    h('thead', {}, h('tr', {}, headings.map(x => h('th', { class: x.startsWith('>') ? 'r' : null }, x.replace('>', ''))))),
    h('tbody', {}, rows.map(r => h('tr', {}, r.map((c, i) => h('td', { class: headings[i].startsWith('>') ? 'r' : null }, c)))))));
}
const head = (title, ...actions) => h('div', { class: 'head' }, h('h1', {}, title), h('div', { class: 'row' }, actions));
const statusTag = s => s.cancelled ? h('span', { class: 'tag bad' }, 'Cancelled') : s.due === 0 ? h('span', { class: 'tag' }, 'Paid')
  : h('span', { class: 'tag warn' }, s.paid ? 'Part paid' : 'Unpaid');

export function download(name, text) {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/plain' })), download: name });
  a.click();
  URL.revokeObjectURL(a.href);
}
// Spreadsheet programs run cells starting with = + - @ as formulas, so those are quoted off.
const csv = rows => rows.map(r => r.map(c => { const s = String(c); return `"${(/^[=+\-@\t]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; }).join(',')).join('\r\n');

// ---------------------------------------------------------------- dialogs

export function productDialog(ctx, item) {
  const d = modal(item ? 'Edit product' : 'Add a product', form([
    field('SKU or code', { name: 'sku', required: true, maxlength: '60', value: item?.sku || '', readonly: item ? 'readonly' : null }),
    field('Description', { name: 'description', required: true, maxlength: '60', value: item?.description || '' }),
    field('Price (Rs)', { name: 'price', required: true, inputmode: 'decimal', value: item ? plain(item.price) : '' }),
    field('In stock', { name: 'stock', required: true, inputmode: 'numeric', value: String(item?.stock ?? 0) }),
    field('Warn me when stock falls to', { name: 'reorderAt', required: true, inputmode: 'numeric', value: String(item?.reorderAt ?? 5) }),
  ], item ? 'Save changes' : 'Add product', v => {
    ctx.store.act(item ? 'updateItem' : 'addItem', tidy(v.sku), tidy(v.description), v.price.trim(), whole(v.stock, 'Stock'), whole(v.reorderAt, 'The warning level'));
    d.close();
    ctx.render();
  }, item ? h('button', { type: 'button', class: 'btn danger', onclick: () => {
    ctx.store.act('removeItem', item.sku); d.close(); ctx.render(); toast('Product removed. Old invoices keep their lines.');
  } }, 'Remove') : null));
}

function restockDialog(ctx, item) {
  const d = modal(`Stock received: ${item.description}`, h('p', { class: 'muted' }, `${item.stock} in stock now.`),
    form([field('Units received', { name: 'quantity', required: true, inputmode: 'numeric' })], 'Add to stock', v => {
      ctx.store.act('restock', item.sku, whole(v.quantity, 'Units'));
      d.close();
      ctx.render();
    }));
}

function customerDialog(ctx, c) {
  const d = modal(c ? 'Edit customer' : 'Add a customer', form([
    field('Customer ID (CNIC or your own reference)', { name: 'id', required: true, maxlength: '60', value: c?.id || '', readonly: c ? 'readonly' : null }),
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

export function invoiceDialog(ctx, id) {
  const { state } = ctx, s = state.sales.find(x => x.id === id);
  if (!s) return;
  const c = state.customers.find(x => x.id === s.customer);
  const label = sku => state.items.find(i => i.sku === sku)?.description || `${sku} (removed)`;
  const history = state.payments.filter(p => p.sale === id);
  const again = () => { d.close(); ctx.render(); invoiceDialog({ ...ctx, state: ctx.store.state() }, id); };
  const d = modal(`Invoice ${s.id}`,
    h('div', { class: 'invoice-head' }, h('div', {}, h('b', {}, c?.name || s.customer), h('div', { class: 'muted' }, c?.phone || '')),
      h('div', {}, h('div', {}, s.date), statusTag(s))),
    table(['Item', '>Qty', '>Price', '>Amount'], s.lines.map(l => [label(l.sku), String(l.quantity), num(money(l.unitPrice)), num(money(l.unitPrice * l.quantity))])),
    h('div', { class: 'totals' },
      h('div', {}, h('span', {}, 'Subtotal'), num(money(s.gross))),
      h('div', {}, h('span', {}, `Discount ${s.discountPercent}%`), num(money(s.gross - s.total))),
      h('div', {}, h('span', {}, 'Total'), num(money(s.total))),
      h('div', {}, h('span', {}, 'Paid'), num(money(s.paid))),
      h('div', {}, h('span', {}, 'Due'), num(money(s.due)))),
    history.length ? h('p', { class: 'muted' }, 'Payments: ', history.map(p => `${p.date} ${money(p.amount)}`).join(', ')) : null,
    s.due > 0 ? h('div', { class: 'no-print' }, h('h3', {}, 'Record a payment'), form([
      field('Amount received (Rs)', { name: 'amount', required: true, inputmode: 'decimal', value: plain(s.due) }),
    ], 'Record payment', v => { ctx.store.act('pay', s.id, v.amount.trim(), today()); toast('Payment recorded.'); again(); })) : null,
    h('div', { class: 'row no-print', style: 'margin-top:.8rem' },
      h('button', { class: 'btn', onclick: () => print() }, 'Print or save as PDF'),
      !s.cancelled && s.paid === 0 ? h('button', { class: 'btn danger', onclick: () => {
        ctx.store.act('cancel', s.id); toast('Sale cancelled and stock returned.'); again();
      } }, 'Cancel sale') : null));
  d.classList.add('wide');
}

// ---------------------------------------------------------------- pages

function lastDays(sales, count) {
  const days = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    const key = new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    days.push({ key, total: sales.filter(s => !s.cancelled && s.date === key).reduce((a, s) => a + s.total, 0) });
  }
  return days;
}

export function overview(ctx) {
  const { state } = ctx, live = state.sales.filter(s => !s.cancelled);
  const month = today().slice(0, 7);
  const sum = (list, key) => list.reduce((a, s) => a + s[key], 0);
  const low = state.items.filter(i => i.stock <= i.reorderAt);
  const days = lastDays(state.sales, 14), most = Math.max(1, ...days.map(d => d.total));
  const soldRecently = sku => {
    const since = lastDays([], 30)[0].key;
    return live.filter(s => s.date >= since).flatMap(s => s.lines).filter(l => l.sku === sku).reduce((a, l) => a + l.quantity, 0);
  };
  const room = stockroom(state.items, sku => productDialog(ctx, state.items.find(i => i.sku === sku)));
  ctx.onLeave(room.destroy);
  const fresh = !state.items.length && !state.customers.length;
  return [
    head('Overview', h('a', { class: 'btn primary', href: '#new' }, 'New sale')),
    fresh ? h('div', { class: 'card', style: 'margin-bottom:.8rem' }, h('h2', {}, 'Set up your shop'),
      h('p', { class: 'muted' }, 'Add your products and customers, then record your first sale. You can also look around with a small bookshop already filled in.'),
      h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: () => productDialog(ctx) }, 'Add first product'),
        h('button', { class: 'btn', onclick: () => ctx.addExample() }, 'Add example data'))) : null,
    h('div', { class: 'kpis' }, [
      [money(sum(live.filter(s => s.date.startsWith(month)), 'total')), 'sales this month'],
      [money(sum(live, 'paid')), 'collected in all'],
      [money(sum(live, 'due')), 'owed to you'],
      [String(low.length), 'products to reorder'],
    ].map(([v, l]) => h('div', { class: 'card' }, h('b', {}, v), h('span', {}, l)))),
    h('div', { class: 'two' },
      h('section', { class: 'card' }, h('h2', {}, 'Stockroom'), room.element),
      h('section', { class: 'card' }, h('h2', {}, 'Sales, last 14 days'),
        h('div', { class: 'bars', role: 'img', 'aria-label': `Daily sales totals, highest ${money(most)}` },
          days.map((d, i) => h('div', { style: `height:${(d.total / most) * 100}%;animation-delay:${i * 30}ms`, title: `${d.key}: ${money(d.total)}` }))),
        h('div', { class: 'axis' }, h('span', {}, days[0].key.slice(5)), h('span', {}, 'Today')),
        h('h3', {}, 'Reorder soon'),
        table(['Product', '>Left', '>Sold in 30 days'], low.slice(0, 6).map(i => [
          h('button', { class: 'btn link', onclick: () => restockDialog(ctx, i) }, i.description), String(i.stock), String(soldRecently(i.sku))]), 'Nothing is running low.'))),
    h('section', { class: 'card' }, h('h2', {}, 'Latest sales'),
      table(['Invoice', 'Date', 'Customer', '>Total', 'Status'], state.sales.slice(-5).reverse().map(s => saleRow(ctx, s)), 'No sales yet.')),
  ];
}

const customerName = (state, id) => state.customers.find(c => c.id === id)?.name || id;
const saleRow = (ctx, s) => [h('button', { class: 'btn small', onclick: () => invoiceDialog(ctx, s.id) }, `#${s.id}`), s.date,
  customerName(ctx.state, s.customer), num(money(s.total)), statusTag(s)];

export function newSale(ctx) {
  const { state, store } = ctx, cart = new Map();
  if (!state.items.length || !state.customers.length)
    return [head('New sale'), h('div', { class: 'card empty' }, h('p', {}, 'A sale needs at least one product and one customer.'),
      h('a', { class: 'btn', href: state.items.length ? '#customers' : '#products' }, state.items.length ? 'Add a customer' : 'Add a product'))];
  const customer = h('select', { 'aria-label': 'Customer', onchange: () => draw() }, state.customers.map(c => h('option', { value: c.id }, `${c.name} (${c.status})`)));
  const search = h('input', { type: 'search', placeholder: 'Find a product', 'aria-label': 'Find a product', oninput: () => list() });
  const catalogue = h('div'), basket = h('div'), error = h('p', { class: 'form-error', role: 'alert' });
  const list = () => {
    const q = search.value.toLowerCase();
    catalogue.replaceChildren(table(['Product', '>Price', '>Stock', ''], state.items.filter(i => `${i.sku} ${i.description}`.toLowerCase().includes(q)).map(i => [
      i.description, num(money(i.price)), String(i.stock),
      h('button', { class: 'btn small', disabled: (cart.get(i.sku) || 0) >= i.stock, 'aria-label': `Add ${i.description}`, onclick: () => { cart.set(i.sku, (cart.get(i.sku) || 0) + 1); draw(); } }, 'Add'),
    ]), 'No product matches.'));
  };
  const draw = () => {
    list();
    error.textContent = '';
    const c = state.customers.find(x => x.id === customer.value), tier = state.tiers[c.status];
    const rows = [...cart].map(([sku, q]) => ({ item: state.items.find(i => i.sku === sku), q }));
    const gross = rows.reduce((a, r) => a + r.item.price * r.q, 0);
    const off = Math.floor((gross * tier.discountPercent + 50) / 100), total = gross - off;
    const over = c.owed + total > tier.creditLimit;
    basket.replaceChildren(
      table(['Item', 'Qty', '>Amount'], rows.map(({ item, q }) => [item.description,
        h('input', { type: 'number', min: '0', max: String(item.stock), value: String(q), style: 'width:5.5rem', 'aria-label': `Quantity of ${item.description}`, onchange: e => {
          const n = Math.min(item.stock, Math.max(0, Math.floor(Number(e.target.value) || 0)));
          if (n) cart.set(item.sku, n); else cart.delete(item.sku);
          draw();
        } }), num(money(item.price * q))]), 'Add products from the list.'),
      h('div', { class: 'totals' }, h('div', {}, h('span', {}, 'Subtotal'), num(money(gross))),
        h('div', {}, h('span', {}, `${c.status} discount ${tier.discountPercent}%`), num(money(off))),
        h('div', {}, h('span', {}, 'Total'), num(money(total)))),
      h('p', { class: over ? 'bad' : 'muted', style: 'margin-top:.6rem' }, `${c.name} owes ${money(c.owed)} of a ${money(tier.creditLimit)} limit.${over ? ' This sale would go over it.' : ''}`));
    save.disabled = !rows.length;
  };
  const paid = h('input', { inputmode: 'decimal', placeholder: '0', 'aria-label': 'Paid now in rupees' });
  const save = h('button', { class: 'btn primary', onclick: () => {
    try {
      const amount = paid.value.trim();
      if (amount && !/^\d{1,9}(\.\d{1,2})?$/.test(amount)) throw new Error('Enter the amount paid as a number, such as 500 or 500.50.');
      const id = store.act('sell', customer.value, [...cart].map(([sku, q]) => `${sku},${q}`).join('\n'), today());
      if (Number(amount) > 0) {
        try { store.act('pay', id, amount, today()); }
        catch { toast('The sale is saved, but the payment was more than the total so it was not recorded.', 'bad'); }
      }
      toast(`Invoice ${id} saved.`);
      location.hash = 'sales';
      setTimeout(() => invoiceDialog({ ...ctx.fresh(), render: ctx.render }, id), 60);
    } catch (e) { error.textContent = e.message; }
  } }, 'Save sale');
  draw();
  return [head('New sale'), h('div', { class: 'two' },
    h('section', { class: 'card' }, h('h2', {}, 'Products'), search, catalogue),
    h('section', { class: 'card' }, h('label', { class: 'field' }, h('span', {}, 'Customer'), customer), basket,
      h('label', { class: 'field' }, h('span', {}, 'Paid now (Rs, leave empty for credit)'), paid), error, save))];
}

export function salesPage(ctx) {
  const { state } = ctx;
  const search = h('input', { type: 'search', placeholder: 'Customer or invoice number', 'aria-label': 'Search sales', oninput: () => draw() });
  const only = h('select', { 'aria-label': 'Filter by status', onchange: () => draw() }, ['All', 'Owing', 'Paid', 'Cancelled'].map(x => h('option', { value: x }, x)));
  const out = h('div');
  const draw = () => {
    const q = search.value.toLowerCase();
    const rows = [...state.sales].reverse().filter(s => `#${s.id} ${customerName(state, s.customer)}`.toLowerCase().includes(q)
      && (only.value === 'All' || (only.value === 'Owing' && s.due > 0) || (only.value === 'Paid' && !s.cancelled && s.due === 0) || (only.value === 'Cancelled' && s.cancelled)));
    out.replaceChildren(table(['Invoice', 'Date', 'Customer', '>Total', 'Status'], rows.map(s => saleRow(ctx, s)), state.sales.length ? 'No sale matches.' : 'No sales yet.'));
  };
  draw();
  return [head('Sales', h('a', { class: 'btn primary', href: '#new' }, 'New sale')),
    h('section', { class: 'card' }, h('div', { class: 'row', style: 'flex-wrap:nowrap;margin-bottom:.6rem' }, search, h('div', { style: 'width:9rem' }, only)), out)];
}

export function products(ctx) {
  const { state } = ctx, out = h('div');
  const search = h('input', { type: 'search', placeholder: 'Search by name or SKU', 'aria-label': 'Search products', oninput: () => draw() });
  const draw = () => {
    const q = search.value.toLowerCase();
    out.replaceChildren(table(['SKU', 'Description', '>Price', '>Stock', ''], state.items.filter(i => `${i.sku} ${i.description}`.toLowerCase().includes(q)).map(i => [
      num(i.sku), i.description, num(money(i.price)),
      i.stock <= i.reorderAt ? h('span', { class: `tag ${i.stock ? 'warn' : 'bad'}` }, i.stock ? `${i.stock} low` : 'Out') : String(i.stock),
      h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => restockDialog(ctx, i) }, 'Restock'), h('button', { class: 'btn small', onclick: () => productDialog(ctx, i) }, 'Edit')),
    ]), state.items.length ? 'No product matches.' : 'No products yet.'));
  };
  draw();
  return [head('Products', h('button', { class: 'btn primary', onclick: () => productDialog(ctx) }, 'Add product')),
    h('section', { class: 'card' }, search, out)];
}

export function customers(ctx) {
  const { state } = ctx;
  const statement = c => {
    const d = modal(`Statement: ${c.name}`, h('p', { class: 'muted' }, `${c.phone}, ${c.status}. Owes ${money(c.owed)}.`),
      table(['Invoice', 'Date', '>Total', '>Paid', '>Due'], state.sales.filter(s => s.customer === c.id && !s.cancelled)
        .map(s => [`#${s.id}`, s.date, num(money(s.total)), num(money(s.paid)), num(money(s.due))]), 'No sales yet.'),
      h('button', { class: 'btn no-print', onclick: () => print() }, 'Print or save as PDF'));
    d.classList.add('wide');
  };
  return [head('Customers', h('button', { class: 'btn primary', onclick: () => customerDialog(ctx) }, 'Add customer')),
    h('section', { class: 'card' }, table(['Name', 'Phone', 'Status', '>Owes', ''], state.customers.map(c => [c.name, c.phone, h('span', { class: 'tag' }, c.status), num(money(c.owed)),
      h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => statement(c) }, 'Statement'), h('button', { class: 'btn small', onclick: () => customerDialog(ctx, c) }, 'Edit'))]), 'No customers yet.'))];
}

export function reports(ctx) {
  const { state, store } = ctx;
  const start = h('input', { type: 'date', 'aria-label': 'From date', value: `${today().slice(0, 8)}01`, onchange: () => draw() });
  const end = h('input', { type: 'date', 'aria-label': 'To date', value: today(), onchange: () => draw() });
  const out = h('div');
  let inRange = [];
  const draw = () => {
    inRange = state.sales.filter(s => !s.cancelled && s.date >= start.value && s.date <= end.value);
    const sum = key => inRange.reduce((a, s) => a + s[key], 0);
    const units = new Map();
    for (const l of inRange.flatMap(s => s.lines)) units.set(l.sku, (units.get(l.sku) || 0) + l.quantity);
    out.replaceChildren(
      h('div', { class: 'kpis', style: 'margin-top:.8rem' }, [[String(inRange.length), 'sales'], [money(sum('total')), 'revenue'], [money(sum('paid')), 'collected'], [money(sum('due')), 'still owed']]
        .map(([v, l]) => h('div', { class: 'card' }, h('b', {}, v), h('span', {}, l)))),
      h('h3', {}, 'Best sellers in this period'),
      table(['Product', '>Units'], [...units].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([sku, n]) => [state.items.find(i => i.sku === sku)?.description || sku, String(n)]), 'No sales in this period.'));
  };
  draw();
  return [head('Reports', h('button', { class: 'btn', onclick: () => {
    if (!inRange.length) return toast('No sales in this period to export.');
    download(`sales-${start.value}-to-${end.value}.csv`, csv([['Invoice', 'Date', 'Customer', 'Total', 'Paid', 'Due'],
      ...inRange.map(s => [s.id, s.date, customerName(state, s.customer), plain(s.total), plain(s.paid), plain(s.due)])]));
  } }, 'Export CSV')),
    h('section', { class: 'card' }, h('div', { class: 'row' }, h('div', {}, start), 'to', h('div', {}, end)), out),
    h('section', { class: 'card', style: 'margin-top:.8rem' }, h('h2', {}, 'Summary of everything'), h('pre', {}, store.shop.report()))];
}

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
    h('section', { class: 'card' }, h('h2', {}, 'Customer statuses'), h('p', { class: 'muted' }, 'The discount applies to new sales. The credit limit is the most a customer may owe at once.'),
      h('div', { class: 'three' }, ['Silver', 'Gold', 'Platinum'].map(name => [name, state.tiers[name]]).map(([name, t]) => h('div', {}, h('h3', {}, name), form([
        field('Discount %', { name: 'percent', inputmode: 'numeric', required: true, value: String(t.discountPercent) }),
        field('Credit limit (Rs)', { name: 'limit', inputmode: 'decimal', required: true, value: plain(t.creditLimit) }),
      ], `Save ${name}`, v => { store.act('setTier', name, whole(v.percent, 'Discount'), v.limit.trim()); toast(`${name} saved.`); }))))),
    h('section', { class: 'card' }, h('h2', {}, 'Backup'), h('p', { class: 'muted' }, 'A backup holds your products, customers, sales and payments. Keep it somewhere safe.'),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => download(`sales-desk-${today()}.json`, JSON.stringify(store.shop.dump())) }, 'Download backup'),
        h('button', { class: 'btn', onclick: () => file.click() }, 'Restore from backup'), file,
        h('button', { class: 'btn danger', onclick: () => {
          const d = modal('Erase the shop?', h('p', {}, 'All products, customers, sales and payments will be removed. Download a backup first if you may want them.'),
            h('button', { class: 'btn danger', onclick: () => { store.replace({}); d.close(); ctx.render(); } }, 'Erase everything'));
        } }, 'Erase everything')))];
}
