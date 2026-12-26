import mongoose from 'mongoose';

// Raw, authenticated objects only. Never persist a delivery URL or include these in list results.
const reference = new mongoose.Schema({
  publicId: { type: String, required: true },
  bytes: { type: Number, min: 1, required: true },
  sha256: { type: String, match: /^[a-f0-9]{64}$/, required: true },
}, { _id: false });

export const privateFile = { type: reference, select: false };
