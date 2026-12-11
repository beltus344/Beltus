import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { PayrollAdvance, PayrollAudit, PayrollEntry, PayrollItem, PayrollSalary } from '../models/payroll.model.js';

await mongoose.connect(env.MONGODB_URI, { autoIndex: false, dbName: env.MONGODB_DB_NAME });
try {
  for (const model of [PayrollSalary, PayrollItem, PayrollEntry, PayrollAdvance, PayrollAudit]) {
    await model.createIndexes();
  }
  console.log('Payroll indexes created.');
} finally {
  await mongoose.disconnect();
}
