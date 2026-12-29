import assert from 'node:assert/strict';
import { test } from 'node:test';
import createShop from '../public/js/core/shop.js';
import { handle } from '../server/app.js';
import { connectPglite, migrate } from '../server/db.js';
import { client, tablesBySchema } from './helpers.js';

const core = await createShop();

test('the WebAssembly shop applies the C++ rules', () => {
  const shop = new core.Shop();
  assert.equal(shop.addItem('A', 'Book', '1000', 100, 5), true);
  assert.equal(shop.addItem('A', 'Again', '1', 1, 5), false);
  assert.match(shop.error(), /already in use/);
  assert.equal(shop.addItem('B', 'Free', '0', 1, 5), false);
  assert.equal(shop.addCustomer('1', 'Gia', '123', 'Gold'), true);
  assert.equal(shop.sell('1', 'A,2\nA,1', '2026-01-01'), 1);
  const s = shop.state().sales[0];
  assert.deepEqual([s.total, s.due, shop.state().items[0].stock], [210000, 210000, 97]);
  assert.equal(shop.sell('1', 'A,1000', '2026-01-01'), -1);
  assert.equal(shop.pay(1, '100', '2026-01-02'), true);
  assert.equal(shop.cancel(1), false);
  const copy = new core.Shop();
  assert.equal(copy.load(shop.dump()), true);
  assert.deepEqual(copy.state(), shop.state());
  assert.equal(copy.load({ 'items.csv': 'broken' }), false);
  assert.equal(copy.state().items.length, 1); // a rejected load changes nothing
  shop.delete();
  copy.delete();
});

test('each account has its own shop, checked and versioned', async () => {
  const db = await migrate(await connectPglite());
  const ann = client(handle, db, 'sales-desk'), ben = client(handle, db, 'sales-desk');
  await ann('POST', '/signup', { name: 'Ann', password: 'correct horse' });
  await ben('POST', '/signup', { name: 'Ben', password: 'correct horse' });
  assert.deepEqual((await ann('GET', '/shop')).data, { files: null, version: 0 });
  const files = { 'items.csv': 'A,Book,10.00,3,1\n' };
  assert.equal((await ann('PUT', '/shop', { files, version: 0 })).data.version, 1);
  assert.equal((await ann('PUT', '/shop', { files, version: 0 })).status, 409);
  assert.equal((await ann('PUT', '/shop', { files, version: 1 })).data.version, 2);
  assert.equal((await ann('PUT', '/shop', { files: { 'items.csv': 'A,Book,free,3\n' }, version: 2 })).status, 400);
  assert.equal((await ann('GET', '/shop')).data.files['items.csv'], 'A,Book,10.00,3,1\n');
  assert.equal((await ben('GET', '/shop')).data.files, null);
  assert.equal((await client(handle, db, 'sales-desk')('GET', '/shop')).status, 401);
  assert.deepEqual(Object.keys(await tablesBySchema(db)), ['sales']);
  await db.close();
});
