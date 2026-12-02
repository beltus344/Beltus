import mongoose from 'mongoose';

const counterSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  value: { type: Number, default: 0 },
}, { versionKey: false, collection: 'counters' });

export const Counter = mongoose.models.Counter || mongoose.model('Counter', counterSchema);
