import { logger } from '../config/logger.js';
import { closeDueAttendance, ensureAttendanceIndexes } from './attendance.service.js';

// Every API instance can run this. The database decides which process closes
// each shift. Align to minute boundaries so local midnight is never relative to startup.
export function startAttendanceScheduler() {
  let stopped = false;
  let timer;
  let running;
  function run() {
    running = ensureAttendanceIndexes()
      .then(() => closeDueAttendance())
      .catch((error) => logger.warn('Automatic attendance logout will retry.', { code: error.code || error.name }))
      .finally(() => {
        if (!stopped) timer = setTimeout(run, 60000 - Date.now() % 60000).unref();
      });
  }
  run();
  return async () => {
    stopped = true;
    clearTimeout(timer);
    await running;
  };
}
