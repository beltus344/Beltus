import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { User } from '../models/user.model.js';
import { migrateClientIds } from '../services/client-id-migration.service.js';

const apply = process.argv.includes('--apply');
const expected = Number(process.argv.find((arg) => arg.startsWith('--expect='))?.slice(9));

try {
  await mongoose.connect(env.MONGODB_URI, {
    dbName: env.MONGODB_DB_NAME, autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 10000,
  });
  const preview = await migrateClientIds();
  console.log('Eligible records', preview);
  if (apply) {
    if (preview.clients !== expected) throw new Error('Use --expect=<reviewed count> after the dry run.');
    await User.collection.createIndex({ clientId: 1 }, { unique: true, sparse: true });
    console.log('Updated records', await migrateClientIds({ apply, expected }));
  }
} catch (error) {
  console.error('Client ID migration stopped.', error.name, error.code || 'Check the connection and reviewed count.');
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
