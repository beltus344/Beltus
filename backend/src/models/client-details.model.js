import mongoose from 'mongoose';

const clientDetailsSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
  clientId: { type: String, required: true, uppercase: true, trim: true, index: true },
  email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
  name: { type: String, required: true, trim: true, maxlength: 160 },
  details: { type: mongoose.Schema.Types.Mixed, default: {} },
}, { timestamps: true, collection: 'client_details' });

export const ClientDetails = mongoose.models.ClientDetails || mongoose.model('ClientDetails', clientDetailsSchema);
