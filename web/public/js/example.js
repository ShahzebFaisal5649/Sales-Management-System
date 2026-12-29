// A small bookshop, added only when the owner asks for it from an empty shop.
import { daysAgo } from './common.js';

export function addExample(store) {
  for (const [name, phone] of [['Paper Mill Supplies', '0300 0000011'], ['Harbour Book Distributors', '0300 0000012']]) store.act('addSupplier', name, phone);
  for (const [sku, name, price, stock, warn, cost, supplier] of [
    ['BK-101', 'Atlas of the World', '2400', 18, 5, '900', 1], ['BK-102', 'Pocket Dictionary', '450', 60, 15, '170', 1], ['BK-103', 'Garden Cookbook', '1850', 9, 5, '700', 1],
    ['ST-201', 'Ruled Notebook A5', '180', 140, 40, '65', 0], ['ST-202', 'Fountain Pen', '950', 14, 6, '380', 0], ['ST-203', 'Ink Bottle 50ml', '320', 6, 8, '120', 0],
    ['ST-204', 'Drawing Set', '700', 11, 4, '480', 0], ['BK-104', 'Short Stories Vol. 1', '690', 25, 6, '260', 1],
  ]) {
    store.act('addItem', sku, name, price, stock, warn);
    store.act('setSource', sku, cost, ['Paper Mill Supplies', 'Harbour Book Distributors'][supplier]);
  }
  for (const [id, name, phone, status] of [
    ['C-001', 'Corner Library', '0300 0000001', 'Gold'], ['C-002', 'Walk-in Trade', '0300 0000002', 'Silver'], ['C-003', 'Hill View School', '0300 0000003', 'Platinum'],
  ]) store.act('addCustomer', id, name, phone, status);
  let order = store.act('order', 'Harbour Book Distributors', 'BK-101,6,900', daysAgo(45));
  store.act('receive', order, daysAgo(43));
  for (const [days, customer, lines, paid] of [
    [38, 'C-001', 'BK-101,2\nBK-104,6', '2000'], [11, 'C-001', 'BK-101,3\nBK-102,10', 'all'], [8, 'C-003', 'ST-201,50\nST-204,4', '3000'], [6, 'C-002', 'ST-202,1\nST-203,2', 'all'],
    [4, 'C-003', 'BK-102,25\nBK-104,8', '5000'], [2, 'C-001', 'BK-103,4', ''], [1, 'C-002', 'ST-201,12\nBK-102,2', 'all'], [0, 'C-002', 'BK-104,2\nST-201,5', 'all'],
  ]) {
    const id = store.act('sell', customer, lines, daysAgo(days), '');
    const due = (store.state().sales.find(s => s.id === id).due / 100).toFixed(2);
    if (paid) store.act('pay', id, paid === 'all' ? due : paid, daysAgo(days));
  }
  store.act('returnGoods', 3, 'ST-204', 1, daysAgo(5));
  store.act('order', 'Paper Mill Supplies', 'ST-203,24,120', daysAgo(1));
  store.act('addExpense', daysAgo(0), 'Delivery fare', '350');
  store.act('addExpense', daysAgo(1), 'Carrier bags', '900');
}
