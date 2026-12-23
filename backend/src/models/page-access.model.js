import mongoose from 'mongoose';

const pageAccessSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  designation: { type: String, required: true },
  pages: { type: Map, of: { type: String, enum: ['view', 'manage'] }, default: {} },
  revision: { type: Number, default: 0 },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true, collection: 'designation_page_access' });

export const PageAccess = mongoose.models.PageAccess || mongoose.model('PageAccess', pageAccessSchema);

// These lists start in browser storage. The first explicit share creates their server copy.
const sharedListSchema = new mongoose.Schema({
  _id: { type: String, enum: ['contacts', 'tasks'] },
  rows: [mongoose.Schema.Types.Mixed],
  revision: { type: Number, default: 1 },
}, { collection: 'shared_workspace_lists' });

export const SharedList = mongoose.models.SharedList || mongoose.model('SharedList', sharedListSchema);
