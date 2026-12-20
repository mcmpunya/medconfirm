// Starts (and initializes on first run) the embedded PostgreSQL server on port 5433.
// Data persists in <project>/.pgdata. Run detached: setsid nohup node scripts/db-start.mjs ...
import EmbeddedPostgres from 'embedded-postgres';
import net from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';

const PORT = 5433;
const DATA_DIR = '/home/z/my-project/medconfirm/.pgdata';

function portOpen(port) {
  return new Promise((resolve) => {
    const s = net.connect({ port }, () => { s.destroy(); resolve(true); });
    s.on('error', () => resolve(false));
    s.setTimeout(500, () => { s.destroy(); resolve(false); });
  });
}

async function waitPort(port, tries = 60) {
  for (let i = 0; i < tries; i++) {
    if (await portOpen(port)) return true;
    await sleep(500);
  }
  return false;
}

// If already running, nothing to do.
if (await waitPort(PORT, 4)) {
  console.log('postgres already running on ' + PORT);
  process.exit(0);
}

const pg = new EmbeddedPostgres({
  databaseDir: DATA_DIR,
  user: 'med',
  password: 'med',
  port: PORT,
  persistent: true,
});

try {
  await pg.initialise();
  console.log('initialized data dir');
} catch (e) {
  console.log('init skipped (already initialized?):', e.message);
}

await pg.start();
try { await pg.createDatabase('medconfirm'); } catch (e) { console.log('createDatabase skipped:', e.message); }
console.log('postgres started on port ' + PORT + ', database medconfirm ready');

// Keep process alive; postgres runs as our child.
await sleep(24 * 3600 * 1000);
