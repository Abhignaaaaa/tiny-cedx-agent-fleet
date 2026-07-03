import db from './db.js';

async function main() {
  try {
    await db.init();
    console.log('Database schema initialization completed successfully.');
    process.exit(0);
  } catch (err) {
    console.error('Database schema initialization failed:', err);
    process.exit(1);
  }
}

main();
