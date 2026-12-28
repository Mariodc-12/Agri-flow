// One-time database update during the Render build. Does nothing elsewhere.
const { execSync } = require('child_process');

if (process.env.RENDER !== 'true') process.exit(0);

// The database may be asleep, so give it a few chances to wake.
for (let attempt = 1; ; attempt++) {
  try {
    execSync('npx prisma db execute --file packages/database/sql/2026-12-account-types.sql', { stdio: 'inherit' });
    console.log('Database update applied.');
    break;
  } catch (error) {
    if (attempt === 6) throw error;
    console.log(`Database update attempt ${attempt} failed; retrying in 10 seconds.`);
    execSync('sleep 10');
  }
}
