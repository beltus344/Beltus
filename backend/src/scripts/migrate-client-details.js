import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { ClientDetails } from '../models/client-details.model.js';
import { Role } from '../models/role.model.js';
import { User } from '../models/user.model.js';

try {
  await connectDatabase();
  const clientRole = await Role.findOne({ name: 'Client' }).select('_id').lean();
  if (!clientRole) {
    console.log('No Client role exists; nothing to migrate.');
  } else {
    const clients = await User.find({ roles: clientRole._id, deletedAt: null }).lean();
    if (clients.length) {
      await ClientDetails.bulkWrite(clients.map((user) => ({
        updateOne: {
          filter: { userId: user._id },
          update: { $setOnInsert: {
            clientId: user.clientId || user.employeeId,
            email: user.email,
            name: `${user.firstName} ${user.lastName}`.trim(),
            details: user.clientProfile || {},
          } },
          upsert: true,
        },
      })));
    }
    const total = await ClientDetails.countDocuments();
    console.log(`Client details collection is ready. ${total} client records are stored in client_details.`);
  }
} finally {
  await disconnectDatabase();
}
