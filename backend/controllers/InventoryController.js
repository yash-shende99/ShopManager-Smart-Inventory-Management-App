import Joi from 'joi';
import Product from '../models/Product.js';
import { paise } from '../money.js';

const money = Joi.any().custom((value, helpers) => {
  const cents = paise(value);
  return cents === null ? helpers.error('any.invalid') : cents / 100;
});
const stock = {
  quantity: Joi.number().integer().min(0).required(),
  actualPrice: money.required(),
  sellingPrice: money.required()
};
const productSchema = Joi.object({
  ...stock,
  name: Joi.string().trim().max(150).required(),
  category: Joi.string().trim().max(100).required(),
  supplier: Joi.string().trim().max(150).required(),
  reorderLevel: Joi.number().integer().min(0).required(),
  discount: money.empty('').default(0),
  expirationDate: Joi.date().iso().empty('')
}).required();

export const AddProduct = async (req, res) => {
  const { error, value } = productSchema.validate(req.body, { stripUnknown: true });
  if (error || value.discount > 100) return res.status(400).json({ message: 'Invalid product details' });
  res.status(201).json(await Product.create({ ...value, owner: req.user.email }));
};

export const ProductList = async (req, res) => {
  const { search } = req.query;
  const query = { owner: req.user.email };
  if (search) {
    if (typeof search !== 'string' || search.length > 100) {
      return res.status(400).json({ message: 'Invalid search' });
    }
    const literal = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    query.$or = ['name', 'category', 'supplier'].map(key => ({
      [key]: { $regex: literal, $options: 'i' }
    }));
  }
  res.json(await Product.find(query));
};

export const DeleteProduct = async (req, res) => {
  const product = await Product.findOneAndDelete({ _id: req.params.id, owner: req.user.email });
  if (!product) return res.status(404).json({ message: 'Product not found' });
  res.json({ message: 'Product deleted successfully' });
};

export const UpdateProduct = async (req, res) => {
  const { error, value } = Joi.object(stock).required().validate(req.body, { stripUnknown: true });
  if (error) return res.status(400).json({ message: 'Invalid stock or price' });
  const product = await Product.findOneAndUpdate(
    { _id: req.params.id, owner: req.user.email },
    { $set: value, $currentDate: { dateUpdated: true } },
    { new: true, runValidators: true }
  );
  if (!product) return res.status(404).json({ message: 'Product not found' });
  res.json(product);
};
