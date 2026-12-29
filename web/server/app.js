// The API: accounts and one saved shop per account. Whatever the browser sends is read
// by the C++ rules in src/store.hpp (WebAssembly) before it is stored.
import createShop from '../public/js/core/shop.js';
import { createApi, fail, rateLimit } from './http.js';

const FILES = ['items.csv', 'customers.csv', 'sales.csv', 'payments.csv', 'tiers.csv', 'suppliers.csv', 'purchases.csv', 'costs.csv', 'returns.csv', 'expenses.csv'];
let core;

// Returns the files rewritten by the C++ code, or explains which line is wrong.
async function check(files) {
  if (!files || typeof files !== 'object') fail(400, 'Nothing to save.');
  core ??= createShop();
  const shop = new (await core).Shop();
  try {
    const clean = Object.fromEntries(FILES.filter(f => typeof files[f] === 'string').map(f => [f, files[f]]));
    if (!shop.load(clean)) fail(400, `The shop data was rejected: ${shop.error()}.`);
    return shop.dump();
  } finally {
    shop.delete();
  }
}

const routes = {
  'GET /shop': {
    async run({ db, me }) {
      const [row] = await db.query('select data, version from shops where user_id=$1', [me.id]);
      return row ? { files: row.data, version: row.version } : { files: null, version: 0 };
    },
  },
  // `version` is the copy the browser started from. If someone saved in between (a second
  // tab or till), nothing is overwritten.
  'PUT /shop': {
    async run({ db, me, body }) {
      await rateLimit(db, `shop:${me.id}`, 2000, 3600);
      const files = await check(body.files);
      const version = Number(body.version);
      if (!Number.isSafeInteger(version) || version < 0) fail(400, 'Missing version.');
      const data = JSON.stringify(files);
      const rows = version === 0
        ? await db.query('insert into shops (user_id, data, version) values ($1,$2,1) on conflict (user_id) do nothing returning version', [me.id, data])
        : await db.query('update shops set data=$2, version=version+1, updated_at=now() where user_id=$1 and version=$3 returning version', [me.id, data, version]);
      if (!rows.length) fail(409, 'This shop was changed somewhere else. Reload to get the latest copy.');
      return { version: rows[0].version };
    },
  },
};

export const { handle, nodeHandler } = createApi({ client: 'sales-desk', cookie: 'sales_session', routes, maxBody: 2 * 1024 * 1024 });
