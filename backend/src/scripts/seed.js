import bcrypt from 'bcrypt';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { env } from '../config/env.js';
import { Role } from '../models/role.model.js';
import { User } from '../models/user.model.js';

try {
  await connectDatabase();
  await Role.updateOne(
    { name: 'Super Admin' },
    {
      $setOnInsert: { description: 'System role; assign only to trusted administrators.', isSystem: true },
      $addToSet: { permissions: { $each: ['system.manage', 'jobs.monitor', 'employees.manage', 'clients.manage'] } },
    },
    { upsert: true },
  );
  await Role.findOneAndUpdate(
    { name: 'Employee' },
    { $setOnInsert: { description: 'Standard employee account.', permissions: [], isSystem: true } },
    { upsert: true, new: true },
  );
  await Role.findOneAndUpdate(
    { name: 'Client' },
    { $setOnInsert: { description: 'Client portal account.', permissions: [], isSystem: true } },
    { upsert: true, new: true },
  );
  const bootstrapValues = [env.BOOTSTRAP_ADMIN_EMPLOYEE_ID, env.BOOTSTRAP_ADMIN_EMAIL, env.BOOTSTRAP_ADMIN_PASSWORD, env.BOOTSTRAP_ADMIN_FIRST_NAME, env.BOOTSTRAP_ADMIN_LAST_NAME];
  if (bootstrapValues.some(Boolean) && !bootstrapValues.every(Boolean)) {
    throw new Error('Set all BOOTSTRAP_ADMIN_* values together, or leave them blank.');
  }
  if (bootstrapValues.every(Boolean)) {
    if (env.BOOTSTRAP_ADMIN_PASSWORD.length < 8) throw new Error('BOOTSTRAP_ADMIN_PASSWORD must be at least 8 characters.');
    const adminRole = await Role.findOne({ name: 'Super Admin' }).select('_id').lean();
    const employeeId = env.BOOTSTRAP_ADMIN_EMPLOYEE_ID.toUpperCase();
    const passwordHash = await bcrypt.hash(env.BOOTSTRAP_ADMIN_PASSWORD, 12);
    await User.updateOne(
      { employeeId },
      {
        $setOnInsert: { email: env.BOOTSTRAP_ADMIN_EMAIL, employeeId, passwordHash, firstName: env.BOOTSTRAP_ADMIN_FIRST_NAME, lastName: env.BOOTSTRAP_ADMIN_LAST_NAME, roles: [adminRole._id], isActive: true },
      },
      { upsert: true },
    );
    console.log(`Seeded admin account ${employeeId}.`);
  } else {
    console.log('Seeded roles. Set BOOTSTRAP_ADMIN_* in backend/.env and rerun npm run backend:db:seed to create the first admin account.');
  }
} finally {
  await disconnectDatabase();
}
