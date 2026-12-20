import Product from '../models/Product.js';
import Customer from '../models/Customer.js';
import jwt from 'jsonwebtoken';
import Bill from '../models/Bill.js';
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import request from 'supertest';
import { randomBytes } from 'node:crypto';

mock.method(dotenv, 'config', () => ({ parsed: {} }));
process.env.JWT_SECRET = randomBytes(32).toString('hex');
delete process.env.MONGO_URL;
const { default: app } = await import('../app.js');
const api = request(app);

test('invalid registration is rejected without a database', async () => {
  await api.post('/api/sign-up').send({ email: 'invalid' }).expect(400);
  assert.equal(mongoose.connection.readyState, 0);
});

const owner = 'shop@example.com';
const token = jwt.sign({ email: owner }, process.env.JWT_SECRET);
const id = new mongoose.Types.ObjectId().toString();
const pay = (history, billId = id) => api.put('/api/bill/update/' + billId)
  .set('Authorization', token).send({ history });

test('protected routes reject absent, invalid, expired and ownerless credentials', async () => {
  await api.post('/api/supplier/supplier-data').expect(401);
  for (const auth of ['invalid', jwt.sign({}, process.env.JWT_SECRET),
    jwt.sign({ email: owner }, process.env.JWT_SECRET, { expiresIn: -1 })]) {
    await api.get('/api/products').set('Authorization', auth).expect(401);
  }
});

test('invalid IDs and payment values never reach storage', async t => {
  const write = t.mock.method(Bill, 'findOneAndUpdate', async () => ({}));
  await pay(1, 'bad').expect(400);
  for (const value of [0, -1, '1x', 0.001, {}, [], true, null, 'Infinity']) {
    await pay(value).expect(400);
  }
  assert.equal(write.mock.callCount(), 0);
});

test('mocked payment scopes a single conditional write and appends matching history', async t => {
  const write = t.mock.method(Bill, 'findOneAndUpdate', async () => ({ deposit: 1.25 }));
  await pay('1.25').expect(200);
  assert.equal(write.mock.callCount(), 1);
  const [filter, [stage], options] = write.mock.calls[0].arguments;
  assert.equal(filter.owner, owner);
  assert.equal(filter._id, id);
  assert.equal(filter.$expr.$lte[0].$add[1], 125);
  assert.deepEqual(filter.$expr.$lte[0], stage.$set.deposit.$divide[0]);
  assert.equal(stage.$set.history.$concatArrays[1][0].depositHistory, 1.25);
  assert.equal(options.new, true);
});

test('mocked payment hides foreign bills and distinguishes excess payments', async t => {
  t.mock.method(Bill, 'findOneAndUpdate', async () => null);
  const lookup = t.mock.method(Bill, 'exists', async () => null);
  await pay(3).expect(404);
  assert.deepEqual(lookup.mock.calls[0].arguments[0], { _id: id, owner });
  lookup.mock.mockImplementation(async () => ({ _id: id }));
  await pay(3).expect(409);
});

test('Bearer credentials work and database errors are redacted', async t => {
  t.mock.method(Bill, 'find', async () => { throw new Error('private details'); });
  const response = await api.get('/api/bill/getbill').set('Authorization', 'Bearer ' + token).expect(500);
  assert.equal(response.text.includes('private details'), false);
});

const cart = { customerName: 'Walk-in', items: [{ productId: id, quantity: 2 }] };
const checkout = body => api.post('/api/bill/create').set('Authorization', token).send(body);

test('checkout rejects bad carts before a transaction', async t => {
  const tx = t.mock.method(mongoose.connection, 'transaction', async () => ({}));
  for (const items of [[], [null], [...cart.items, ...cart.items], [{ productId: 'bad', quantity: 1 }],
    ...[0, -1, 1.5, '2'].map(quantity => ({ productId: id, quantity })).map(item => [item])]) {
    await checkout({ ...cart, items }).expect(400);
  }
  await checkout({ ...cart, deposit: -1 }).expect(400);
  assert.equal(tx.mock.callCount(), 0);
});

function mockCheckout(t, product) {
  const session = {};
  t.mock.method(mongoose.connection, 'transaction', fn => fn(session));
  const stock = t.mock.method(Product, 'findOneAndUpdate', async () => product);
  const save = t.mock.method(Bill.prototype, 'save', async function () { return this; });
  return { session, stock, save };
}

test('mocked checkout uses stored pricing and passes one session to stock and bill writes', async t => {
  const { session, stock, save } = mockCheckout(t, { name: 'Tea', sellingPrice: 10.05, discount: 5 });
  const { body } = await checkout({
    ...cart, deposit: '2.50', items: [{ ...cart.items[0], price: 1, discount: 100, total: 0 }]
  }).expect(201);
  assert.equal(body.grandTotal, 19.10);
  assert.equal(body.items[0].productName, 'Tea');
  assert.equal(body.history[0].depositHistory, 2.5);
  const [filter, update, options] = stock.mock.calls[0].arguments;
  assert.deepEqual(filter, { owner, _id: id, quantity: { $gte: 2 } });
  assert.equal(update.$inc.quantity, -2);
  assert.equal(options.session, session);
  assert.equal(save.mock.calls[0].arguments[0].session, session);
});

test('mocked checkout stops on foreign customer, excess deposit and unavailable stock', async t => {
  const { stock, save } = mockCheckout(t, { sellingPrice: 1 });
  const lookup = t.mock.method(Customer, 'findOne', () => ({ session: async () => null }));
  await checkout({ ...cart, customerId: id }).expect(404);
  assert.deepEqual(lookup.mock.calls[0].arguments[0], { _id: id, owner });
  assert.equal(stock.mock.callCount(), 0);
  await checkout({ ...cart, deposit: 3 }).expect(400);
  stock.mock.mockImplementation(async () => null);
  await checkout(cart).expect(409);
  assert.equal(save.mock.callCount(), 0);
});

test('unsupported transactions fail closed', async t => {
  t.mock.method(mongoose.connection, 'transaction', async () => { throw Object.assign(new Error(), { code: 20 }); });
  await checkout(cart).expect(503);
});

test('readiness reports a disconnected database without exposing configuration', async () => {
  await api.get('/health').expect(503, { status: 'unavailable' });
});

test('invalid JSON, reminders and missing supplier receipts return client errors', async () => {
  await api.post('/api/login').type('json').send('{').expect(400);
  await api.post('/api/customer/send-reminders').set('Authorization', token).send({ days: -1 }).expect(400);
  await api.post('/api/supplier/supplier-data').set('Authorization', token).send({}).expect(400);
});

test('mocked inventory rejects malformed stock and ignores ownership overrides', async t => {
  const create = t.mock.method(Product, 'create', async product => product);
  const body = {
    name: 'Tea', category: 'Food', supplier: 'Supplier', quantity: '1', reorderLevel: '0',
    actualPrice: '5.25', sellingPrice: '10', owner: 'other@example.com', discount: '', expirationDate: ''
  };
  const add = data => api.post('/api/inventory/add').set('Authorization', token).send(data);
  for (const invalid of [{ quantity: -1 }, { sellingPrice: '2x' }, { discount: 101 }]) {
    await add({ ...body, ...invalid }).expect(400);
  }
  const response = await add(body).expect(201);
  assert.equal(create.mock.callCount(), 1);
  assert.equal(response.body.owner, owner);
  assert.equal(response.body.actualPrice, 5.25);
  assert.equal(response.body.discount, 0);
});

test('mocked inventory search treats regex characters literally', async t => {
  const find = t.mock.method(Product, 'find', async () => []);
  await api.get('/api/inventory/list').query({ search: 'a.*' }).set('Authorization', token).expect(200);
  assert.equal(find.mock.calls[0].arguments[0].$or[0].name.$regex, 'a\\.\\*');
});

test('mocked customer save failure returns a sanitized response', async t => {
  t.mock.method(Customer.prototype, 'save', async () => { throw new Error('internal detail'); });
  await api.post('/api/customer/add').set('Authorization', token)
    .send({ customerName: 'Customer', email: 'customer@example.com', phoneNumber: '9000000000' })
    .expect(500, { message: 'Unable to create customer' });
});
