import dotenv from 'dotenv';

// `pnpm dev` runs from apps/api, while the settings files are at the repository root. `neon deploy` writes .env.local.
// Tests never read them, so that they cannot reach a real database or send real emails.
if (process.env.NODE_ENV !== 'test') {
  dotenv.config({ path: ['.env.local', '../../.env.local', '.env', '../../.env'], quiet: true });
}

export const isProduction = process.env.NODE_ENV === 'production';
export const webOrigin = new URL(process.env.WEB_URL ?? 'http://localhost:3000').origin;
export const demoResetEnabled = !isProduction && process.env.ALLOW_DEMO_RESET === 'true';
