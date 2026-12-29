// The shop: the C++ rules (WebAssembly) holding the data, saved to this device and, when
// signed in, to the account.
import createShop from './core/shop.js';
import { toast } from './ui.js';

const LOCAL = 'sales-desk';
const readLocal = () => { try { return JSON.parse(localStorage.getItem(LOCAL)) || {}; } catch { return {}; } };

export async function createStore(api, onStatus) {
  const shop = new (await createShop()).Shop();
  let account = null, version = 0, queue = Promise.resolve(), stale = false;

  const load = files => { if (!shop.load(files || {})) { toast(`Saved data could not be read: ${shop.error()}.`, 'bad'); return false; } return true; };
  let damaged = !load(readLocal());

  async function push() {
    const out = await api('shop', { method: 'PUT', body: { files: shop.dump(), version } });
    version = out.version;
    onStatus('Saved to your account');
  }
  function save() {
    if (!account) {
      if (damaged) return toast('Changes are not being saved, to protect the copy that could not be read.', 'bad');
      try { localStorage.setItem(LOCAL, JSON.stringify(shop.dump())); onStatus('Saved on this device'); }
      catch { onStatus('Not saved: browser storage is full or blocked'); }
      return;
    }
    onStatus('Saving');
    queue = queue.then(async () => {
      if (stale) return;
      try { await push(); }
      catch (e) {
        if (e.status === 409) {
          stale = true;
          await useAccount(account);
          toast('This shop was changed on another screen. The latest copy is now shown; please redo your last change.', 'bad');
          dispatchEvent(new Event('shop-reloaded'));
        } else {
          onStatus('Not saved to your account yet');
          toast(e.message, 'bad');
        }
      }
    });
  }

  const summary = files => Boolean(files && ['items.csv', 'customers.csv', 'suppliers.csv', 'expenses.csv'].some(f => files[f]));

  async function useAccount(user) {
    const saved = await api('shop');
    account = user;
    version = saved.version;
    stale = false;
    const device = readLocal();
    if (saved.files) {
      // If the account copy cannot be read, stay on this device so it is never overwritten.
      if (!load(saved.files)) { account = null; throw new Error('Your saved shop could not be opened, so nothing was changed.'); }
    }
    else if (summary(device)) {
      load(device);
      await push();
      localStorage.removeItem(LOCAL);  // moved, so the next person here does not inherit it
      toast('The shop on this device has moved into your account.');
    }
    else load({});
    onStatus('Saved to your account');
  }

  return {
    shop,
    state: () => shop.state(),
    // Runs one change. The C++ rules either apply all of it or none.
    act(method, ...args) {
      const result = shop[method](...args);
      if (result === false || result === -1) throw new Error(shop.error());
      save();
      return result;
    },
    useAccount,
    useDevice() {
      account = null;
      damaged = !load(readLocal());
      onStatus('Saved on this device');
    },
    replace(files) {
      if (!shop.load(files)) throw new Error(`That backup was rejected: ${shop.error()}.`);
      damaged = false;
      save();
    },
  };
}
