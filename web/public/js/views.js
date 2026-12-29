// The counter side of the shop: overview, new sale, invoices and stock.
import { h, field, form, modal, toast } from './ui.js';
import { age, ageing, card, customerName, csv, daysAgo, download, figures, head, itemName, money, num, parseCsv, plain, statusTag, sum, table, tidy, today, whole, dayBook } from './common.js';
import { stockroom } from './three/stockroom.js';

// ---------------------------------------------------------------- dialogs

export function productDialog(ctx, item) {
  const d = modal(item ? 'Edit product' : 'Add a product', form([
    field('SKU or barcode', { name: 'sku', required: true, maxlength: '60', value: item?.sku || '', readonly: item ? 'readonly' : null }),
    field('Description', { name: 'description', required: true, maxlength: '60', value: item?.description || '' }),
    h('div', { class: 'pair' },
      field('Selling price (Rs)', { name: 'price', required: true, inputmode: 'decimal', value: item ? plain(item.price) : '' }),
      field('Cost price (Rs, optional)', { name: 'cost', inputmode: 'decimal', value: item?.cost ? plain(item.cost) : '' })),
    h('div', { class: 'pair' },
      field('In stock', { name: 'stock', required: true, inputmode: 'numeric', value: String(item?.stock ?? 0) }),
      field('Reorder when stock falls to', { name: 'reorderAt', required: true, inputmode: 'numeric', value: String(item?.reorderAt ?? 5) })),
    field('Usual supplier', { name: 'supplier', value: item?.supplier || '', options: [['', 'None'], ...ctx.state.suppliers.map(s => [s.name, s.name])] }),
  ], item ? 'Save changes' : 'Add product', v => {
    const sku = tidy(v.sku);
    if (v.cost.trim() && !/^\d{1,9}(\.\d{1,2})?$/.test(v.cost.trim())) throw new Error('Enter the cost as an amount, such as 420 or 420.50.');
    ctx.store.act(item ? 'updateItem' : 'addItem', sku, tidy(v.description), v.price.trim(), whole(v.stock, 'Stock'), whole(v.reorderAt, 'The reorder level'));
    ctx.store.act('setSource', sku, v.cost.trim(), v.supplier);
    d.close();
    ctx.render();
  }, item ? h('button', { type: 'button', class: 'btn danger', onclick: () => {
    try { ctx.store.act('removeItem', item.sku); d.close(); ctx.render(); toast('Product removed. Old invoices keep their lines.'); } catch (e) { toast(e.message, 'bad'); }
  } }, 'Remove') : null));
}

export function restockDialog(ctx, item) {
  const d = modal(`Stock received: ${item.description}`, h('p', { class: 'muted' }, `${item.stock} in stock now. For goods on a supplier order, receive the order under Purchases instead.`),
    form([field('Units received', { name: 'quantity', required: true, inputmode: 'numeric' })], 'Add to stock', v => {
      ctx.store.act('restock', item.sku, whole(v.quantity, 'Units'));
      d.close();
      ctx.render();
    }));
}

export function invoiceDialog(ctx, id) {
  const state = ctx.store.state(), s = state.sales.find(x => x.id === id);
  if (!s) return;
  const c = state.customers.find(x => x.id === s.customer);
  const history = state.payments.filter(p => p.sale === id), back = state.returns.filter(r => r.sale === id);
  const again = () => { d.close(); ctx.render(); invoiceDialog(ctx, id); };
  const printAs = kind => { document.body.dataset.print = kind; addEventListener('afterprint', () => delete document.body.dataset.print, { once: true }); print(); };
  const canReturn = !s.cancelled && s.lines.some(l => l.quantity > l.returned);
  const d = modal(`Invoice ${s.id}`,
    h('div', { class: 'invoice-head' }, h('div', {}, h('b', {}, c?.name || s.customer), h('div', { class: 'muted' }, c?.phone || '')),
      h('div', {}, h('div', {}, s.date), statusTag(s))),
    table(['Item', '>Qty', '>Price', '>Amount'], s.lines.map(l => [
      h('span', {}, itemName(state, l.sku), l.returned ? h('small', { class: 'red' }, ` ${l.returned} returned`) : null),
      String(l.quantity - l.returned), num(money(l.unitPrice)), num(money(l.unitPrice * (l.quantity - l.returned)))]), ''),
    h('div', { class: 'totals' },
      h('div', {}, h('span', {}, 'Subtotal'), num(money(s.gross))),
      h('div', {}, h('span', {}, `Discount ${s.discountPercent}%`), num(money(s.gross - s.total))),
      h('div', {}, h('span', {}, 'Total'), num(money(s.total))),
      h('div', {}, h('span', {}, 'Paid'), num(money(s.paid))),
      h('div', {}, h('span', {}, 'Due'), num(money(s.due)))),
    history.length ? h('p', { class: 'muted small' }, 'Payments: ', history.map(p => `${p.date} ${money(p.amount)}`).join(', ')) : null,
    back.length ? h('p', { class: 'small red' }, 'Credit notes: ', back.map(r => `${r.date} ${r.quantity} x ${itemName(state, r.sku)}, ${money(r.credit)} off${r.refund ? `, ${money(r.refund)} refunded` : ''}`).join('; ')) : null,
    s.due > 0 ? h('div', { class: 'no-print' }, h('h3', {}, 'Record a payment'), form([
      field('Amount received (Rs)', { name: 'amount', required: true, inputmode: 'decimal', value: plain(s.due) }),
    ], 'Record payment', v => { ctx.store.act('pay', s.id, v.amount.trim(), today()); toast('Payment recorded.'); again(); })) : null,
    canReturn ? h('details', { class: 'no-print' }, h('summary', {}, 'Take goods back'), form([
      field('Item returned', { name: 'sku', options: s.lines.filter(l => l.quantity > l.returned).map(l => [l.sku, `${itemName(state, l.sku)} (${l.quantity - l.returned} can come back)`]) }),
      field('Units', { name: 'quantity', required: true, inputmode: 'numeric', value: '1' }),
    ], 'Issue credit note', v => {
      const before = ctx.store.state().sales.find(x => x.id === s.id).paid;
      ctx.store.act('returnGoods', s.id, v.sku, whole(v.quantity, 'Units'), today());
      const refunded = before - ctx.store.state().sales.find(x => x.id === s.id).paid;
      toast(refunded ? `Credit note issued. Hand back ${money(refunded)}.` : 'Credit note issued and the amount due reduced.');
      again();
    })) : null,
    h('div', { class: 'row no-print actions' },
      h('button', { class: 'btn', onclick: () => printAs('a4') }, 'Print invoice or save PDF'),
      h('button', { class: 'btn', onclick: () => printAs('receipt') }, 'Print till receipt'),
      !s.cancelled && s.paid === 0 && !back.length ? h('button', { class: 'btn danger', onclick: () => {
        ctx.store.act('cancel', s.id); toast('Sale cancelled and stock returned.'); again();
      } }, 'Cancel sale') : null));
  d.classList.add('wide');
}

// ---------------------------------------------------------------- pages

function lastDays(sales, count) {
  return Array.from({ length: count }, (_, i) => {
    const key = daysAgo(count - 1 - i);
    return { key, total: sum(sales.filter(s => !s.cancelled && s.date === key), 'total') };
  });
}

export function overview(ctx) {
  const { state } = ctx, live = state.sales.filter(s => !s.cancelled);
  const month = today().slice(0, 7);
  const low = state.items.filter(i => i.stock <= i.reorderAt);
  const days = lastDays(state.sales, 14), most = Math.max(1, ...days.map(d => d.total));
  const since = daysAgo(29);
  const soldRecently = sku => live.filter(s => s.date >= since).flatMap(s => s.lines).filter(l => l.sku === sku).reduce((a, l) => a + l.quantity - l.returned, 0);
  const room = stockroom(state.items, sku => productDialog(ctx, state.items.find(i => i.sku === sku)));
  ctx.onLeave(room.destroy);
  const fresh = !state.items.length && !state.customers.length;
  const book = dayBook(state, today()), overdue = ageing(state).filter(r => r.oldest > 30);
  return [
    head('Overview', new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), h('a', { class: 'btn primary', href: '#new' }, 'New sale')),
    fresh ? h('div', { class: 'card setup' }, h('h2', {}, 'Set up your shop'),
      h('p', { class: 'muted' }, 'Add your products and customers, then record your first sale. You can also look around with a small bookshop already filled in.'),
      h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: () => productDialog(ctx) }, 'Add first product'),
        h('button', { class: 'btn', onclick: () => ctx.addExample() }, 'Add example data'))) : null,
    figures([
      [money(sum(live.filter(s => s.date.startsWith(month)), 'total')), 'sales this month'],
      [money(book.in - book.out), 'cash movement today'],
      [money(sum(live, 'due')), overdue.length ? `owed to you, ${overdue.length} over 30 days` : 'owed to you', overdue.length ? 'red' : ''],
      [String(low.length), 'products to reorder', low.length ? 'red' : ''],
    ]),
    card('Stockroom', room.element),
    h('div', { class: 'two' },
      card('Sales, last 14 days',
        h('div', { class: 'bars', role: 'img', 'aria-label': `Daily sales totals, highest ${money(most)}` },
          days.map((d, i) => h('div', { style: `height:${(d.total / most) * 100}%;animation-delay:${i * 35}ms`, title: `${d.key}: ${money(d.total)}` }))),
        h('div', { class: 'axis' }, h('span', {}, days[0].key.slice(5)), h('span', {}, 'Today'))),
      card('Reorder soon',
        table(['Product', '>Left', '>Sold in 30 days'], low.slice(0, 6).map(i => [
          h('button', { class: 'btn link', onclick: () => restockDialog(ctx, i) }, i.description), String(i.stock), String(soldRecently(i.sku))]), 'Nothing is running low.'),
        low.length ? h('a', { class: 'btn', href: '#purchases' }, 'Order from suppliers') : null)),
    card('Latest sales', table(['Invoice', 'Date', 'Customer', '>Total', 'Status'], state.sales.slice(-5).reverse().map(s => saleRow(ctx, s)), 'No sales yet.')),
  ];
}

const saleRow = (ctx, s) => [h('button', { class: 'btn small', onclick: () => invoiceDialog(ctx, s.id) }, `#${s.id}`), s.date,
  customerName(ctx.state, s.customer), num(money(s.total)), statusTag(s)];

export function newSale(ctx) {
  const { state, store } = ctx, cart = new Map();
  if (!state.items.length || !state.customers.length)
    return [head('Counter'), h('div', { class: 'card empty' }, h('p', {}, 'A sale needs at least one product and one customer.'),
      h('a', { class: 'btn', href: state.items.length ? '#customers' : '#products' }, state.items.length ? 'Add a customer' : 'Add a product'))];
  const customer = h('select', { 'aria-label': 'Customer', onchange: () => draw() }, state.customers.map(c => h('option', { value: c.id }, `${c.name} (${c.status})`)));
  const add = (item, n = 1) => {
    const q = (cart.get(item.sku) || 0) + n;
    if (q > item.stock) return toast(item.stock ? `Only ${item.stock} of ${item.description} in stock.` : `${item.description} is out of stock.`, 'bad');
    cart.set(item.sku, q);
    draw();
  };
  const matches = () => { const q = search.value.trim().toLowerCase(); return state.items.filter(i => `${i.sku} ${i.description}`.toLowerCase().includes(q)); };
  // A barcode scanner types the code and presses Enter.
  const search = h('input', { type: 'search', class: 'scan', placeholder: 'Scan or search, then Enter', 'aria-label': 'Scan or search products', autocomplete: 'off',
    oninput: () => list(),
    onkeydown: e => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const q = search.value.trim().toLowerCase();
      if (!q) return;
      const found = state.items.find(i => i.sku.toLowerCase() === q) || (matches().length === 1 ? matches()[0] : null);
      if (!found) return toast('No single product matches that.', 'bad');
      search.value = '';
      add(found);
    } });
  const catalogue = h('div'), basket = h('div'), error = h('p', { class: 'form-error', role: 'alert' });
  const list = () => catalogue.replaceChildren(matches().length ? h('div', { class: 'tiles' }, matches().map(i => h('button', {
    type: 'button', class: 'tile', disabled: (cart.get(i.sku) || 0) >= i.stock, onclick: () => add(i), 'aria-label': `Add ${i.description}`,
  }, h('b', {}, i.description), num(money(i.price)), h('small', { class: i.stock <= i.reorderAt ? 'red' : 'muted' }, i.stock ? `${i.stock} in stock` : 'Out of stock')))) : h('div', { class: 'empty' }, 'No product matches.'));
  let total = 0;
  const draw = () => {
    list();
    error.textContent = '';
    const c = state.customers.find(x => x.id === customer.value), tier = state.tiers[c.status];
    const rows = [...cart].map(([sku, q]) => ({ item: state.items.find(i => i.sku === sku), q }));
    const gross = rows.reduce((a, r) => a + r.item.price * r.q, 0);
    const off = Math.floor((gross * tier.discountPercent + 50) / 100);
    total = gross - off;
    const given = /^\d{1,9}(\.\d{1,2})?$/.test(paid.value.trim()) ? Math.round(Number(paid.value) * 100) : 0;
    const credit = Math.max(0, total - given), over = credit > 0 && c.owed + credit > tier.creditLimit;
    const cost = rows.reduce((a, r) => a + r.item.cost * r.q, 0);
    const costed = rows.length && rows.every(r => r.item.cost);
    basket.replaceChildren(
      table(['Item', 'Qty', '>Amount'], rows.map(({ item, q }) => [item.description,
        h('input', { type: 'number', min: '0', max: String(item.stock), value: String(q), class: 'qty', 'aria-label': `Quantity of ${item.description}`, onchange: e => {
          const n = Math.min(item.stock, Math.max(0, Math.floor(Number(e.target.value) || 0)));
          if (n) cart.set(item.sku, n); else cart.delete(item.sku);
          draw();
        } }), num(money(item.price * q))]), 'Scan or pick a product.'),
      h('div', { class: 'totals' }, h('div', {}, h('span', {}, 'Subtotal'), num(money(gross))),
        h('div', {}, h('span', {}, `${c.status} discount ${tier.discountPercent}%`), num(money(off))),
        h('div', { class: 'grand' }, h('span', {}, 'Total'), num(money(total)))),
      h('p', { class: over ? 'red small' : 'muted small' }, `${c.name} owes ${money(c.owed)} of a ${money(tier.creditLimit)} limit. ${credit ? `This sale adds ${money(credit)} on credit.` : ''}${over ? ' That would go over the limit: take more payment now.' : ''}`),
      costed && total < cost ? h('p', { class: 'note small' }, `After the discount this sale is ${money(cost - total)} below what the goods cost you.`) : h('span'));
    save.disabled = !rows.length;
  };
  const paid = h('input', { inputmode: 'decimal', placeholder: '0', 'aria-label': 'Paid now in rupees', oninput: () => draw() });
  const full = h('button', { type: 'button', class: 'btn', onclick: () => { paid.value = plain(total); draw(); } }, 'Full amount');
  const save = h('button', { class: 'btn primary big', onclick: () => {
    try {
      const amount = paid.value.trim();
      if (amount && !/^\d{1,9}(\.\d{1,2})?$/.test(amount)) throw new Error('Enter the amount paid as a number, such as 500 or 500.50.');
      const id = store.act('sell', customer.value, [...cart].map(([sku, q]) => `${sku},${q}`).join('\n'), today(), amount);
      toast(`Invoice ${id} saved.`);
      location.hash = 'sales';
      setTimeout(() => invoiceDialog(ctx, id), 80);
    } catch (e) { error.textContent = e.message; }
  } }, 'Save sale');
  draw();
  return [head('Counter', 'Ring up a sale. Only the unpaid part counts against the credit limit.'), h('div', { class: 'two' },
    card('Products', search, catalogue),
    h('section', { class: 'card slip' }, h('h2', {}, 'Sale slip'), h('label', { class: 'field' }, h('span', {}, 'Customer'), customer), basket,
      h('label', { class: 'field' }, h('span', {}, 'Paid now (Rs, leave empty for credit)'), h('div', { class: 'joined' }, paid, full)), error, save))];
}

export function salesPage(ctx) {
  const { state } = ctx;
  const search = h('input', { type: 'search', placeholder: 'Customer or invoice number', 'aria-label': 'Search sales', oninput: () => draw() });
  const only = h('select', { 'aria-label': 'Filter by status', onchange: () => draw() }, ['All', 'Owing', 'Paid', 'With returns', 'Cancelled'].map(x => h('option', { value: x }, x)));
  const out = h('div');
  const test = { All: () => true, Owing: s => s.due > 0, Paid: s => !s.cancelled && s.due === 0, 'With returns': s => s.lines.some(l => l.returned), Cancelled: s => s.cancelled };
  let shown = [];
  const draw = () => {
    const q = search.value.toLowerCase();
    shown = [...state.sales].reverse().filter(s => `#${s.id} ${customerName(state, s.customer)}`.toLowerCase().includes(q) && test[only.value](s));
    out.replaceChildren(table(['Invoice', 'Date', 'Customer', '>Total', 'Status'], shown.map(s => saleRow(ctx, s)), state.sales.length ? 'No sale matches.' : 'No sales yet.'));
  };
  draw();
  return [head('Sales', 'Open an invoice to take a payment, take goods back or print it.',
    h('button', { class: 'btn', onclick: () => shown.length ? download(`invoices-${today()}.csv`, csv([['Invoice', 'Date', 'Customer', 'Total', 'Paid', 'Due'], ...shown.map(s => [s.id, s.date, customerName(state, s.customer), plain(s.total), plain(s.paid), plain(s.due)])])) : toast('Nothing to export.') }, 'Export CSV'),
    h('a', { class: 'btn primary', href: '#new' }, 'New sale')),
    card(null, h('div', { class: 'toolbar' }, search, only), out)];
}

// Adds or updates products from a spreadsheet. Nothing is saved until the owner confirms.
function importDialog(ctx, text) {
  const rows = parseCsv(text.replace(/^\uFEFF/, ''));
  if (rows.length && /sku/i.test(rows[0][0])) rows.shift();
  if (!rows.length) return toast('That file has no product rows.', 'bad');
  if (rows.length > 1000) return toast('Import up to 1000 products at a time.', 'bad');
  const known = new Set(ctx.state.items.map(i => i.sku));
  const d = modal('Import products', h('p', {}, `${rows.length} rows: ${rows.filter(r => known.has(tidy(r[0]))).length} update existing products, the rest are new.`),
    table(['SKU', 'Description', '>Price', '>Stock'], rows.slice(0, 8).map(r => [tidy(r[0]), tidy(r[1]), tidy(r[2]), tidy(r[3])]), ''),
    rows.length > 8 ? h('p', { class: 'muted small' }, `and ${rows.length - 8} more`) : null,
    h('button', { class: 'btn primary', onclick: () => {
      let done = 0;
      const failed = [];
      rows.forEach((r, n) => {
        const [sku, description, price, stock = '0', reorder = '5', cost = ''] = r.map(tidy);
        try {
          if (cost && !/^\d{1,9}(\.\d{1,2})?$/.test(cost)) throw new Error('The cost is not an amount.');
          ctx.store.act(known.has(sku) ? 'updateItem' : 'addItem', sku, description, price || '', whole(stock || '0', 'Stock'), whole(reorder || '5', 'Reorder level'));
          if (cost) ctx.store.act('setSource', sku, cost, ctx.store.state().items.find(i => i.sku === sku).supplier);
          known.add(sku);
          done++;
        } catch (e) { failed.push(`Row ${n + 1} (${sku || 'no SKU'}): ${e.message}`); }
      });
      d.close();
      ctx.render();
      if (!failed.length) return toast(`${done} products imported.`);
      modal('Import finished', h('p', {}, `${done} imported, ${failed.length} not:`), h('ul', {}, failed.slice(0, 20).map(f => h('li', {}, f))));
    } }, 'Import'));
}

export function products(ctx) {
  const { state } = ctx, out = h('div');
  const search = h('input', { type: 'search', placeholder: 'Search by name, SKU or supplier', 'aria-label': 'Search products', oninput: () => draw() });
  const file = h('input', { type: 'file', accept: '.csv,text/csv', hidden: true, async onchange() {
    const f = file.files[0];
    file.value = '';
    if (f) f.size > 500000 ? toast('That file is too large.', 'bad') : importDialog(ctx, await f.text());
  } });
  const draw = () => {
    const q = search.value.toLowerCase();
    out.replaceChildren(table(['SKU', 'Description', '>Cost', '>Price', '>Stock', ''], state.items.filter(i => `${i.sku} ${i.description} ${i.supplier}`.toLowerCase().includes(q)).map(i => [
      num(i.sku), h('span', {}, i.description, i.supplier ? h('small', { class: 'muted block' }, i.supplier) : null),
      i.cost ? num(money(i.cost)) : h('span', { class: 'muted' }, 'not set'), num(money(i.price)),
      i.stock <= i.reorderAt ? h('span', { class: `tag ${i.stock ? 'warn' : 'bad'}` }, i.stock ? `${i.stock} low` : 'Out') : String(i.stock),
      h('div', { class: 'row end' }, h('button', { class: 'btn small', onclick: () => restockDialog(ctx, i) }, 'Restock'), h('button', { class: 'btn small', onclick: () => productDialog(ctx, i) }, 'Edit')),
    ]), state.items.length ? 'No product matches.' : 'No products yet.'));
  };
  draw();
  const value = state.items.reduce((a, i) => a + i.cost * i.stock, 0);
  return [head('Stock', state.items.length ? `${state.items.length} products. Stock at cost: ${money(value)}.` : 'Your products and what is on the shelf.',
    h('button', { class: 'btn', onclick: () => file.click() }, 'Import CSV'), file,
    h('button', { class: 'btn', onclick: () => download('products.csv', csv([['SKU', 'Description', 'Price', 'Stock', 'Reorder level', 'Cost', 'Supplier'], ...state.items.map(i => [i.sku, i.description, plain(i.price), i.stock, i.reorderAt, i.cost ? plain(i.cost) : '', i.supplier])])) }, 'Export CSV'),
    h('button', { class: 'btn primary', onclick: () => productDialog(ctx) }, 'Add product')),
    card(null, h('div', { class: 'toolbar' }, search), out,
      h('p', { class: 'muted small' }, 'Import columns: SKU, description, price, stock, reorder level, cost. Only the first three are required.'))];
}
