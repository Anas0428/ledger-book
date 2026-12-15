import { PORT, HOST, ensureDataDirs, IS_TEST } from './config.js';
import { openDb, closeDb } from './db/database.js';
import { seed } from './db/seed.js';
import { createApp } from './app.js';
import { maybeRunAutoBackup } from './services/backupService.js';

ensureDataDirs();
openDb();
seed();

const app = createApp();
const server = app.listen(PORT, HOST, () => {
  console.log(`Ledger Book API listening on http://${HOST}:${PORT}`);
  console.log('Local data store ready.');
});

let backupTimer = null;
if (!IS_TEST) {
  const runAutoBackup = async () => {
    try {
      const result = await maybeRunAutoBackup();
      if (result) console.log(`Automatic backup created: ${result.filename}`);
    } catch (error) {
      console.error('Automatic backup failed:', error.message);
    }
  };
  setTimeout(runAutoBackup, 15_000);
  backupTimer = setInterval(runAutoBackup, 10 * 60 * 1000);
}

function shutdown(signal) {
  console.log(`\n${signal} received. Closing Ledger Book.`);
  if (backupTimer) clearInterval(backupTimer);
  server.close(() => {
    closeDb();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 5000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('uncaughtException', (error) => {
  console.error('Uncaught exception:', error);
});
process.on('unhandledRejection', (error) => {
  console.error('Unhandled rejection:', error);
});
