import { startFileMaintenance } from './services/private-file-migration.service.js';
import { startAttendanceScheduler } from './services/attendance-scheduler.js';
import { createServer } from 'node:http';
import jwt from 'jsonwebtoken';
import { Server as SocketServer } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { app } from './app.js';
import { env, frontendOrigins } from './config/env.js';
import { logger } from './config/logger.js';
import { captureOperationalError, flushMonitoring } from './config/sentry.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { redis } from './config/redis.js';
import { User } from './models/user.model.js';
import { subscribeSocketEvents, userRoomName } from './services/socket-events.service.js';
import { createSocketAuthentication } from './services/socket-auth.service.js';
import { closeQueues } from './jobs/queues/registry.js';

const httpServer = createServer(app);
const io = new SocketServer(httpServer, {
  cors: { origin: frontendOrigins, credentials: true },
  serveClient: false,
});

let socketRedisClients = [];
if (redis) {
  const subscriber = redis.duplicate({ connectionName: 'beltuz-crm-socket-subscriber' });
  const eventSubscriber = redis.duplicate({ connectionName: 'beltuz-crm-event-subscriber' });
  socketRedisClients = [redis, subscriber, eventSubscriber];
  io.adapter(createAdapter(redis, subscriber));
  for (const client of socketRedisClients) {
    if (client.status === 'wait') {
      client.connect().catch((error) => logger.warn('Redis client will reconnect in the background', { code: error.code || 'UNKNOWN' }));
    }
  }
  const subscribeEvents = () => {
    subscribeSocketEvents(eventSubscriber, io)
      .then(() => logger.info('Redis enabled for shared Socket.IO events and auth rate limits'))
      .catch((error) => {
        logger.warn('Socket event subscription unavailable; Redis will reconnect', { code: error.code || 'UNKNOWN' });
        captureOperationalError(error, { source: 'socket', operation: 'adapter-subscribe', throttleKey: 'socket-subscribe' });
      });
  };
  if (eventSubscriber.status === 'ready') subscribeEvents();
  else eventSubscriber.once('ready', subscribeEvents);
} else {
  logger.warn('REDIS_URL is empty; using process-local rate limits and Socket.IO events');
}

io.use(createSocketAuthentication({
  verifyToken: (token) => jwt.verify(token, env.JWT_ACCESS_SECRET, {
    issuer: 'beltuz-crm-api', audience: 'beltuz-crm', algorithms: ['HS256'],
  }),
  findActiveUser: (id) => User.findOne({ _id: id, isActive: true, deletedAt: null }).select('_id').lean(),
  onLookupError: (error) => captureOperationalError(error, { source: 'socket', operation: 'authenticate', throttleKey: 'socket-auth' }),
}));

io.on('connection', (socket) => {
  socket.on('error', (error) => {
    captureOperationalError(error, { source: 'socket', operation: 'socket-error', throttleKey: 'socket-error' });
  });
  // Assign only the room derived from the verified token, never from client input.
  socket.join(userRoomName(socket.data.userId));
  logger.info('Authenticated socket connected', { socketId: socket.id });
});

let shuttingDown = false;
let workerStartup;
let stopFileMaintenance;
let stopAttendanceScheduler;
let workerRetry;
function startLocalWorkers() {
  workerStartup = import('./jobs/workers/index.js')
    .then(({ startWorkers }) => startWorkers({ manageDatabase: false }))
    .catch((error) => {
      logger.warn('Local background workers could not start. Check Redis availability.', { code: error.code || 'UNKNOWN' });
      if (!shuttingDown) workerRetry = setTimeout(startLocalWorkers, 10_000).unref();
    });
}

// Hostinger loads this entry with require(), so keep async startup inside a function.
async function start() {
  await connectDatabase();
  if (shuttingDown) return;
  stopAttendanceScheduler = startAttendanceScheduler();

  httpServer.listen(env.PORT, () => {
    if (!shuttingDown) stopFileMaintenance = startFileMaintenance();
    logger.info('CRM API listening', { port: env.PORT, environment: env.NODE_ENV });
    if (!shuttingDown && process.argv.includes('--with-workers') && env.REDIS_URL) startLocalWorkers();
  });
}

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info('Shutting down API', { signal });
  setTimeout(() => process.exit(1), 10_000).unref();
  clearTimeout(workerRetry);
  await Promise.all([stopFileMaintenance?.(), stopAttendanceScheduler?.()]);
  await io.close();
  await (await workerStartup)?.close();
  await Promise.allSettled([
    disconnectDatabase(),
    closeQueues(),
    ...socketRedisClients.map((client) => client.quit()),
  ]);
  await flushMonitoring();
  process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

start().catch((error) => {
  logger.error('CRM API startup failed', { name: error.name, code: error.code ?? error.cause?.code });
  process.exit(1);
});
