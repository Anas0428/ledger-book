import { PORT, HOST, IS_TEST } from './config.js';
import { closeDb } from './db/database.js';
import { seed } from './db/seed.js';
import { createApp } from './app.js';
import { maybeRunAutoBackup } from './services/backupService.js';

const app = createApp();

async function main() {
  await seed();
  const server = app.listen(PORT, HOST, () => {
    console.log(`Ledger Book API listening on http://${HOST}:${PORT}`);
    console.log('Database ready.');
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

  const shutdown = (signal) => {
    console.log(`\n${signal} received. Closing Ledger Book.`);
    if (backupTimer) clearInterval(backupTimer);
    server.close(async () => {
      await closeDb();
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch(async (error) => {
  console.error('Failed to start Ledger Book:', error);
  await closeDb();
  process.exit(1);
});

process.on('uncaughtException', (error) => {
  console.error('Uncaught exception:', error);
});
process.on('unhandledRejection', (error) => {
  console.error('Unhandled rejection:', error);
});
