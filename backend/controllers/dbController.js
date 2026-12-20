import mongoose from 'mongoose';

export async function connectDatabase() {
  if (!process.env.MONGO_URL?.trim() || !process.env.JWT_SECRET?.trim()) {
    throw new Error('MONGO_URL and JWT_SECRET are required');
  }
  try {
    await mongoose.connect(process.env.MONGO_URL);
  } catch {
    throw new Error('MongoDB connection failed');
  }
}
