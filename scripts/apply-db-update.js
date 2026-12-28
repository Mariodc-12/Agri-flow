// Applies the additive database update during the Render build. Does nothing elsewhere.
const { execSync } = require('child_process');

if (process.env.RENDER !== 'true') process.exit(0);
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set.');

execSync('npx prisma db execute --file packages/database/sql/2026-12-production-readiness.sql', {
  stdio: 'inherit',
});
console.log('Database update applied.');
