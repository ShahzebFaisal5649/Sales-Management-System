import { $, accountDialog, apiClient, authDialog, h, toast } from './ui.js';
import { createStore } from './store.js';
import { addExample } from './example.js';
import * as views from './views.js';

const api = apiClient('sales-desk');
const main = $('#main'), account = $('#account'), saved = $('#saved');
const pages = { overview: views.overview, new: views.newSale, sales: views.salesPage, products: views.products, customers: views.customers, reports: views.reports, settings: views.settings };
let user = null, offline = '', cleanups = [], store;

const context = () => ({
  store,
  state: store.state(),
  render,
  fresh: context,
  onLeave: fn => cleanups.push(fn),
  addExample: () => { addExample(store); render(); toast('Example data added. Erase it in Settings whenever you like.'); },
});

function render() {
  const name = location.hash.slice(1) in pages ? location.hash.slice(1) : 'overview';
  cleanups.splice(0).forEach(fn => fn());
  document.querySelectorAll('.side nav a').forEach(a => a.toggleAttribute('aria-current', a.hash === `#${name}`));
  account.textContent = user ? user.name : 'Sign in';
  try { main.replaceChildren(h('div', { class: 'page' }, pages[name](context()))); }
  catch (e) { console.error(e); main.replaceChildren(h('p', { class: 'loading' }, 'This page could not be shown. Reload to try again.')); }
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
addEventListener('hashchange', () => { document.querySelectorAll('dialog').forEach(d => d.close()); render(); main.focus({ preventScroll: true }); scrollTo(0, 0); });
addEventListener('shop-reloaded', render);
render();
api('me').then(d => d.user && signedIn(d.user), e => { offline = e.message; });
