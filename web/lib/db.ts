import 'server-only';
import { neon } from '@neondatabase/serverless';

// Server only. DATABASE_URL is a secret and never reaches the browser.
export function getSql() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  return neon(url);
}
