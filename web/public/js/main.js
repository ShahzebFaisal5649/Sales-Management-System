import { $, accountDialog, apiClient, authDialog, h, modal, toast } from './ui.js';
import { createStore } from './store.js';
import { addExample } from './example.js';
import * as counter from './views.js';
import * as office from './office.js';
import { money } from './common.js';

const api = apiClient('sales-desk');
const main = $('#main'), account = $('#account'), saved = $('#saved');
const pages = { home: office.home, overview: counter.overview, new: counter.newSale, sales: counter.salesPage, products: counter.products,
  purchases: office.purchases, customers: office.customers, money: office.moneyPage, reports: office.reports, settings: office.settings };
const titles = { home: 'Home', overview: 'Overview', new: 'Counter', sales: 'Sales', products: 'Stock', purchases: 'Purchases', customers: 'Customers', money: 'Day book', reports: 'Reports', settings: 'Settings' };
let user = null, offline = '', cleanups = [], store;
const memory = {};  // small choices that survive a redraw, such as the day being looked at

const context = () => {
  const ctx = {
    memory, store, render,
    onLeave: fn => cleanups.push(fn),
    addExample: () => { addExample(store); render(); toast('Example data added. Erase it in Settings whenever you like.'); },
  };
  Object.defineProperty(ctx, 'state', { value: store.state(), enumerable: true });
  return ctx;
};

const route = () => (location.hash.slice(1) in pages ? location.hash.slice(1) : 'home');

function render() {
  const name = route();
  cleanups.splice(0).forEach(fn => fn());
  document.querySelectorAll('.tabs a').forEach(a => {
    a.toggleAttribute('aria-current', a.hash === `#${name}`);
    if (a.hash === `#${name}`) a.parentElement.scrollTo({ left: a.offsetLeft - 40 });
  });
  account.textContent = user ? user.name : 'Sign in';
  document.title = name === 'home' ? 'Sales Desk: stock, sales and credit for a small shop' : `${titles[name]} | Sales Desk`;
  try { main.replaceChildren(h('div', { class: `page page-${name}` }, pages[name](context()))); reveal(); }
  catch (e) { console.error(e); main.replaceChildren(h('p', { class: 'loading' }, 'This page could not be shown. Reload to try again.')); }
}

const seen = new IntersectionObserver(entries => entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); seen.unobserve(e.target); } }), { threshold: 0.12 });
const reveal = () => main.querySelectorAll('.reveal').forEach(el => seen.observe(el));

// Ctrl or Command K: jump to a page, product, customer or invoice.
function palette() {
  if (document.querySelector('dialog')) return;
  const state = store.state();
  const go = hash => () => { d.close(); location.hash = hash; };
  const entries = [
    ...Object.entries(titles).map(([k, v]) => ({ text: v, kind: 'Page', run: go(k) })),
    ...state.items.map(i => ({ text: `${i.description} ${i.sku}`, kind: `Product, ${i.stock} in stock`, run: () => { d.close(); counter.productDialog(context(), i); } })),
    ...state.sales.map(s => ({ text: `Invoice ${s.id}`, kind: `${s.date}, ${money(s.total)}`, run: () => { d.close(); counter.invoiceDialog(context(), s.id); } })),
    ...state.customers.map(c => ({ text: c.name, kind: `Customer, owes ${money(c.owed)}`, run: go('customers') })),
  ];
  const list = h('ul', { class: 'results' });
  let shown = [];
  const input = h('input', { type: 'search', placeholder: 'Page, product, customer or invoice', 'aria-label': 'Search everything', oninput: () => draw(),
    onkeydown: e => {
      if (e.key === 'Enter') { e.preventDefault(); shown[0]?.run(); }
      if (e.key === 'ArrowDown') { e.preventDefault(); list.querySelector('button')?.focus(); }
    } });
  const draw = () => {
    const q = input.value.trim().toLowerCase();
    shown = entries.filter(e => e.text.toLowerCase().includes(q)).slice(0, 9);
    list.replaceChildren(...shown.map(e => h('li', {}, h('button', { type: 'button', onclick: e.run }, h('span', {}, e.text), h('small', {}, e.kind)))));
  };
  const d = modal('Find anything', input, list);
  list.addEventListener('keydown', e => {
    const items = [...list.querySelectorAll('button')], at = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); items[at + 1]?.focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); (items[at - 1] || input).focus(); }
  });
  draw();
  input.focus();
}

async function signedIn(u) {
  try { await store.useAccount(u); user = u; }
  catch (e) { toast(e.message, 'bad'); }
  render();
}

store = await createStore(api, text => { saved.textContent = text; });
saved.textContent = 'Saved on this device';
account.addEventListener('click', () => {
  if (offline) return toast(offline, 'bad');
  if (user) return accountDialog(api, user, () => { user = null; store.useDevice(); render(); });
  authDialog(api, signedIn, 'Your shop is then saved to your account and can be opened on another computer. No email needed.');
});
$('#find').addEventListener('click', palette);
addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); palette(); } });
$('.skip').addEventListener('click', e => { e.preventDefault(); main.focus(); main.scrollIntoView(); });
addEventListener('hashchange', () => { document.querySelectorAll('dialog').forEach(d => d.close()); render(); main.focus({ preventScroll: true }); scrollTo(0, 0); });
addEventListener('shop-reloaded', render);
render();
api('me').then(d => d.user && signedIn(d.user), e => { offline = e.message; });
