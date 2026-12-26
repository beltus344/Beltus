import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { legacyFileCounts, stageLegacyFiles } from '../services/private-file-migration.service.js';

async function main() {
  await mongoose.connect(env.MONGODB_URI, {
    dbName: env.MONGODB_DB_NAME, autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 10_000,
  });
  const before = await legacyFileCounts();
  console.log('MongoDB files before staging', before);
  if (process.argv.includes('--stage') && Object.values(before).some(Boolean)) {
    console.log('Verified private copies', await stageLegacyFiles());
    console.log('MongoDB originals retained', await legacyFileCounts());
  }
}

main().catch((error) => {
  // Avoid printing database connection strings, private URLs or file contents.
  console.error('Staging stopped. Originals retained.', error.name, error.code || error.http_code || '');
  process.exitCode = 1;
}).finally(() => mongoose.disconnect());
