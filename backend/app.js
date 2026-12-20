import mongoose from 'mongoose';
import express from "express"
import cors from "cors"
import bodyParser from "body-parser"
import authRoutes from "./routes/authRoutes.js"
import inventoryRoutes from './routes/inventoryRoutes.js';
import billRoutes from './routes/billRoutes.js';
import profileRoutes from "./routes/profileRoutes.js";
import  productRoutes from "./routes/productRoutes.js"
import customerRoutes from "./routes/customerRoutes.js"
import supplierRoutes  from "./routes/supplierRoutes.js"

const app = express()

app.use(bodyParser.json());
app.use(cors({ origin: process.env.FRONTEND_ORIGIN || 'http://localhost:5173' }));
app.get('/health', (req, res) => {
  const ready = mongoose.connection.readyState === 1;
  res.status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'unavailable' });
});
app.use("/api",authRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/bill', billRoutes);
app.use('/api',profileRoutes)
app.use('/api',productRoutes)
app.use('/api/customer',customerRoutes)
app.use('/api/supplier',supplierRoutes)

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.type === 'entity.too.large' || error.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ message: 'Request too large' });
  }
  if (error.status === 400 || error.name === 'CastError' || error.name === 'ValidationError' || error.name === 'MulterError') {
    return res.status(400).json({ message: 'Invalid request' });
  }
  res.status(500).json({ message: 'Internal server error' });
});

export default app;
