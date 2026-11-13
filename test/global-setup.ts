import { execSync } from 'child_process';
import { join } from 'path';

/** Recreates the e2e database from the migrations before the suite runs. */
export default function globalSetup(): void {
  execSync('npx prisma migrate reset --force --skip-seed --skip-generate', {
    cwd: join(__dirname, '..'),
    env: { ...process.env, DATABASE_URL: 'file:./e2e.db' },
    stdio: 'inherit',
  });
}
