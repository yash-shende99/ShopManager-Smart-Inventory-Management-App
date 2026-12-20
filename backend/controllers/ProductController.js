import Product from '../models/Product.js';

export const ShopProduct = async (req, res) => {
  res.json(await Product.find({ owner: req.user.email }));
};
