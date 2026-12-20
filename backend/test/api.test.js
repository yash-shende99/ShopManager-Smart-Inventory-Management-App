import Product from '../models/Product.js';
import Bill from '../models/Bill.js';
import { before, after, test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import request from 'supertest';
import User from '../models/User.js';

let database, api;

function localMongoBinary() {
  if (process.env.MONGOMS_SYSTEM_BINARY) return process.env.MONGOMS_SYSTEM_BINARY;
  if (process.platform !== 'win32' || !process.env.ProgramFiles) return;

  // Use an installed executable with a fresh data directory, never the running service.
  return ['8.3', '8.2', '8.1', '8.0', '7.0']
    .map(version => join(process.env.ProgramFiles, 'MongoDB', 'Server', version, 'bin', 'mongod.exe'))
    .find(path => existsSync(path));
}

before(async () => {
  mock.method(dotenv, 'config', () => ({ parsed: {} }));
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  delete process.env.MONGO_URL;
  const { default: app } = await import('../app.js');
  assert.equal(mongoose.connection.readyState, 0);
  const downloadDir = fileURLToPath(new URL('../node_modules/.cache/mongodb-binaries/', import.meta.url));
  database = await MongoMemoryReplSet.create({
    binary: {
      systemBinary: localMongoBinary(),
      downloadDir: process.env.MONGOMS_DOWNLOAD_DIR || downloadDir
    },
    replSet: { count: 1 }
  });
  await mongoose.connect(database.getUri('shopmanager_test'));
  api = request(app);
});

after(async () => {
  try {
    await mongoose.disconnect();
  } finally {
    await database?.stop();
    mock.restoreAll();
  }
});

async function account(name) {
  const email = name + '@example.com';
  const password = 'test-password';
  await api.post('/api/sign-up').send({
    name, email, password, phoneNumber: '9000000000'
  }).expect(200);
  const { body } = await api.post('/api/login').send({ email, password }).expect(200);
  assert.ok(body.jwttoken);
  const user = await User.findOne({ email });
  assert.notEqual(user.password, password);
  return { id: user._id, token: body.jwttoken };
}

test('signup stores a hashed password and login issues a token', async () => {
  await account('Smoke');
});

test('a foreign payment fails and competing payments cannot exceed the balance', async () => {
  const seller = await account('seller');
  const other = await account('other');
  const bill = await Bill.create({
    owner: 'seller@example.com', customerName: 'Buyer', billNumber: 'race',
    grandTotal: 10, netQuantity: 1
  });
  const pay = (user, history) => api.put('/api/bill/update/' + bill.id)
    .set('Authorization', user.token).send({ history });
  await pay(other, 1).expect(404);
  const results = await Promise.all([pay(seller, 7.55), pay(seller, 7.55)]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  await pay(seller, '2.45').expect(200);
  const saved = await Bill.findById(bill.id);
  assert.equal(saved.deposit, 10);
  assert.deepEqual(Array.from(saved.history, h => h.depositHistory), [7.55, 2.45]);
});

test('checkout rolls back a late failure and concurrent buyers cannot oversell', async () => {
  const user = await account('checkout');
  const owner = 'checkout@example.com';
  const product = await Product.create({
    owner, name: 'Tea', category: 'Food', actualPrice: 5, sellingPrice: 10,
    quantity: 1, reorderLevel: 1, supplier: 'Shop', discount: 10
  });
  const line = { productId: product.id, quantity: 1, price: 0 };
  const buy = items => api.post('/api/bill/create').set('Authorization', user.token)
    .send({ customerName: 'Buyer', items });
  await buy([line, { ...line, productId: new mongoose.Types.ObjectId().toString() }]).expect(409);
  assert.equal((await Product.findById(product.id)).quantity, 1);
  assert.equal(await Bill.countDocuments({ owner }), 0);
  const results = await Promise.all([buy([line]), buy([line])]);
  assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
  assert.equal((await Product.findById(product.id)).quantity, 0);
  const bills = await Bill.find({ owner });
  assert.equal(bills.length, 1);
  assert.equal(bills[0].grandTotal, 9);
});
