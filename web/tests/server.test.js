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
  assert.equal(shop.sell('1', 'A,2\nA,1', '2026-01-01', ''), 1);
  const s = shop.state().sales[0];
  assert.deepEqual([s.total, s.due, shop.state().items[0].stock], [210000, 210000, 97]);
  assert.equal(shop.sell('1', 'A,1000', '2026-01-01', ''), -1);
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

test('returns, purchase orders, expenses and counter payments', () => {
  const shop = new core.Shop();
  shop.addItem('A', 'Book', '1000', 100, 5);
  shop.addCustomer('1', 'Sam', '123', 'Silver');
  assert.equal(shop.sell('1', 'A,50', '2026-02-01', ''), -1); // over the credit limit
  assert.equal(shop.sell('1', 'A,50', '2026-02-01', '60000'), -1); // more than the total
  assert.equal(shop.sell('1', 'A,50', '2026-02-01', '50000'), 1); // paid at the counter
  assert.equal(shop.addSupplier('Mill', '9'), true);
  assert.equal(shop.setSource('A', '400', 'Mill'), true);
  assert.equal(shop.setSource('A', '400', 'Nobody'), false);
  assert.equal(shop.order('Mill', 'A,10,400', '2026-02-02'), 1);
  assert.equal(shop.removeItem('A'), false);
  assert.match(shop.error(), /purchase order/);
  assert.equal(shop.receive(1, '2026-02-03'), true);
  assert.equal(shop.receive(1, '2026-02-03'), false);
  assert.equal(shop.sell('1', 'A,2', '2026-02-04', '500'), 2);
  assert.equal(shop.returnGoods(2, 'A', 3, '2026-02-05'), false);
  assert.equal(shop.returnGoods(2, 'A', 2, '2026-02-05'), true);
  assert.equal(shop.addExpense('2026-02-05', 'Rent', '250'), 1);
  assert.equal(shop.addExpense('2026-02-30', 'Rent', '250'), -1);
  const s = shop.state();
  assert.deepEqual([s.sales[1].total, s.sales[1].paid, s.returns[0].refund, s.items[0].stock], [0, 0, 50000, 60]);
  const copy = new core.Shop();
  assert.equal(copy.load(shop.dump()), true);
  assert.deepEqual(copy.state(), s);
  shop.delete();
  copy.delete();
});

test('the server keeps every data file', async () => {
  const db = await migrate(await connectPglite());
  const ann = client(handle, db, 'sales-desk');
  await ann('POST', '/signup', { name: 'Ann', password: 'correct horse' });
  const files = { 'suppliers.csv': 'Mill,9\n', 'expenses.csv': '1,2026-02-05,Rent,250.00\n' };
  assert.equal((await ann('PUT', '/shop', { files, version: 0 })).status, 200);
  const saved = (await ann('GET', '/shop')).data.files;
  assert.equal(saved['suppliers.csv'], files['suppliers.csv']);
  assert.equal(saved['expenses.csv'], files['expenses.csv']);
  await db.close();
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
