// A small bookshop, added only when the owner asks for it from an empty shop.
import { today } from './views.js';

export function addExample(store) {
  const ago = n => { const d = new Date(`${today()}T12:00:00`); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };
  for (const [sku, name, price, stock, warn] of [
    ['BK-101', 'Atlas of the World', '2400', 18, 5], ['BK-102', 'Pocket Dictionary', '450', 60, 15], ['BK-103', 'Garden Cookbook', '1850', 9, 5],
    ['ST-201', 'Ruled Notebook A5', '180', 140, 40], ['ST-202', 'Fountain Pen', '950', 14, 6], ['ST-203', 'Ink Bottle 50ml', '320', 6, 8],
    ['ST-204', 'Drawing Set', '1200', 11, 4], ['BK-104', 'Short Stories Volume 1', '690', 25, 6],
  ]) store.act('addItem', sku, name, price, stock, warn);
  for (const [id, name, phone, status] of [
    ['C-001', 'Corner Library', '0300 0000001', 'Gold'], ['C-002', 'Nadia Khan', '0300 0000002', 'Silver'], ['C-003', 'Hill View School', '0300 0000003', 'Platinum'],
  ]) store.act('addCustomer', id, name, phone, status);
  for (const [days, customer, lines, paid] of [
    [11, 'C-001', 'BK-101,3\nBK-102,10', 'all'], [8, 'C-003', 'ST-201,50\nST-204,4', '3000'], [6, 'C-002', 'ST-202,1\nST-203,2', 'all'],
    [4, 'C-003', 'BK-102,25\nBK-104,8', '5000'], [2, 'C-001', 'BK-103,4', ''], [0, 'C-002', 'BK-104,2\nST-201,5', 'all'],
  ]) {
    const id = store.act('sell', customer, lines, ago(days));
    if (paid) store.act('pay', id, paid === 'all' ? (store.state().sales.find(s => s.id === id).due / 100).toFixed(2) : paid, ago(days));
  }
}
