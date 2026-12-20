import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import Joi from 'joi';
import { paise } from '../money.js';
import Product from '../models/Product.js';
import Customer from '../models/Customer.js';
import Bill from '../models/Bill.js';

const objectId = Joi.string().hex().length(24).lowercase();
const checkout = Joi.object({
  customerName: Joi.string().trim().max(150).required(),
  phoneNumber: Joi.string().trim().max(30).allow(''),
  customerId: objectId.allow(''),
  deposit: Joi.any().default(0),
  items: Joi.array().min(1).max(100).unique('productId').items(Joi.object({
    productId: objectId.required(),
    quantity: Joi.number().strict().integer().positive().required()
  }).unknown()).required()
}).required();

class CheckoutError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const CreateBill = async (req, res) => {
  const owner = req.user.email;
  const { value, error } = checkout.validate(req.body);
  const deposit = paise(value?.deposit);
  if (error || deposit === null) {
    return res.status(400).json({ message: 'Invalid customer, deposit or cart items' });
  }

  try {
    const bill = await mongoose.connection.transaction(async session => {
      const { customerId } = value;
      let { customerName, phoneNumber } = value;
      if (customerId) {
        const customer = await Customer.findOne({ _id: customerId, owner }).session(session);
        if (!customer) throw new CheckoutError(404, 'Customer not found');
        customerName = customer.customerName;
        phoneNumber = customer.phoneNumber;
      }

      let total = 0;
      let netQuantity = 0;
      const items = [];
      // Run sequentially on one session. Any error aborts all prior decrements.
      for (const { productId, quantity } of value.items) {
        const product = await Product.findOneAndUpdate(
          { _id: productId, owner, quantity: { $gte: quantity } },
          { $inc: { quantity: -quantity }, $currentDate: { dateUpdated: true } },
          { session }
        );
        if (!product) throw new CheckoutError(409, 'Product unavailable or insufficient stock');
        const price = paise(product.sellingPrice);
        const discount = paise(product.discount ?? 0);
        const gross = price * quantity;
        if (price === null || discount === null || discount > 10000 || !Number.isSafeInteger(gross)) {
          throw new CheckoutError(409, 'Invalid product price or discount');
        }
        // Discount in basis points. Round once per line to the nearest paisa.
        const line = Number((BigInt(gross) * BigInt(10000 - discount) + 5000n) / 10000n);
        total += line;
        netQuantity += quantity;
        if (total >= 1e14 || !Number.isSafeInteger(netQuantity)) {
          throw new CheckoutError(400, 'Cart exceeds supported limits');
        }
        items.push({
          productId, productName: product.name, quantity, price: price / 100,
          discount: discount / 100, total: line / 100
        });
      }
      if (deposit > total) throw new CheckoutError(400, 'Deposit exceeds total');
      const doc = new Bill({
        owner, customerName, phoneNumber, customerId, items, netQuantity,
        billNumber: 'BILL-' + randomUUID(), grandTotal: total / 100, deposit: deposit / 100,
        history: deposit ? [{ depositHistory: deposit / 100, paymentMethod: 'Cash' }] : []
      });
      return doc.save({ session });
    });
    res.status(201).json(bill);
  } catch (err) {
    if (err instanceof CheckoutError) return res.status(err.status).json({ message: err.message });
    if (err.code === 20 || err.name === 'MongoServerSelectionError') {
      return res.status(503).json({ message: 'Checkout requires a transaction-capable database' });
    }
    throw err;
  }
};

export const GetBill = async (req, res) => {
  res.json(await Bill.find({ owner: req.user.email }));
};

export const UpdateBill = async (req, res) => {
  const { billId } = req.params;
  const amount = paise(req.body?.history);
  if (!mongoose.isObjectIdOrHexString(billId) || !amount) {
    return res.status(400).json({ message: 'Invalid bill ID or payment amount' });
  }

  const filter = { _id: billId, owner: req.user.email };
  const cents = field => ({ $round: [{ $multiply: [field, 100] }, 0] });
  const nextPaid = { $add: [cents({ $ifNull: ['$deposit', 0] }), amount] };
  const entry = {
    _id: new mongoose.Types.ObjectId(), date: new Date(),
    depositHistory: amount / 100, paymentMethod: 'Cash'
  };
  // Check the balance and write both fields against the same document version.
  const bill = await Bill.findOneAndUpdate(
    { ...filter, $expr: { $lte: [nextPaid, cents('$grandTotal')] } },
    [{ $set: {
      deposit: { $divide: [nextPaid, 100] },
      history: { $concatArrays: [{ $ifNull: ['$history', []] }, [entry]] }
    } }],
    { new: true }
  );
  if (bill) return res.json({ message: 'History updated successfully', bill });
  if (await Bill.exists(filter)) return res.status(409).json({ message: 'Payment exceeds balance' });
  res.status(404).json({ message: 'Bill not found' });
};
