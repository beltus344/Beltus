import mongoose from 'mongoose';

const actorSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  name: { type: String, trim: true, maxlength: 160, default: '' },
  employeeId: { type: String, trim: true, uppercase: true, maxlength: 40, default: '' },
  email: { type: String, trim: true, lowercase: true, maxlength: 254, default: '' },
  phone: { type: String, trim: true, maxlength: 40, default: '' },
  role: { type: String, trim: true, maxlength: 40, default: '' },
  department: { type: String, trim: true, maxlength: 100, default: '' },
}, { _id: false });

const eventSchema = new mongoose.Schema({
  action: { type: String, required: true, maxlength: 80 },
  message: { type: String, trim: true, maxlength: 2000, default: '' },
  actor: { type: actorSchema, required: true },
  assignedUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  createdAt: { type: Date, default: Date.now },
}, { _id: false });

const submissionSchema = new mongoose.Schema({
  notes: { type: String, trim: true, maxlength: 5000, default: '' },
  deliverableUrl: { type: String, trim: true, maxlength: 2000, default: '' },
  submittedAt: { type: Date, default: null },
  submittedBy: { type: actorSchema, default: null },
}, { _id: false });

const projectSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 180 },
  description: { type: String, trim: true, maxlength: 10000, default: '' },
  serviceType: { type: String, required: true, enum: ['Web Development', 'Digital Marketing', 'Other'], index: true },
  clientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
  clientName: { type: String, required: true, trim: true, maxlength: 160 },
  clientCompany: { type: String, trim: true, maxlength: 160, default: '' },
  clientEmail: { type: String, trim: true, lowercase: true, maxlength: 254, default: '' },
  estimatedValue: { type: Number, min: 0, max: 1000000000, default: 0 },
  dueDate: { type: Date, required: true, index: true },
  status: { type: String, enum: ['Pending Review', 'Assigned', 'In Progress', 'Submitted', 'Revision Requested', 'Completed', 'Declined'], default: 'Pending Review', index: true },
  createdBy: { type: actorSchema, required: true },
  assignedTo: { type: actorSchema, default: null },
  assignedAt: { type: Date, default: null },
  submission: { type: submissionSchema, default: () => ({}) },
  events: { type: [eventSchema], default: [] },
}, { timestamps: true, collection: 'projects' });

projectSchema.index({ status: 1, updatedAt: -1 });
projectSchema.index({ 'assignedTo.userId': 1, status: 1, dueDate: 1 });
projectSchema.index({ 'createdBy.userId': 1, createdAt: -1 });

export const Project = mongoose.models.Project || mongoose.model('Project', projectSchema);
