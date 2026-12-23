import dotenv from 'dotenv';

// `pnpm dev` runs from apps/api, while the README puts .env at the repository root.
dotenv.config({ path: ['.env', '../../.env'], quiet: true });

export const isProduction = process.env.NODE_ENV === 'production';
export const webOrigin = new URL(process.env.WEB_URL ?? 'http://localhost:3000').origin;
export const demoResetEnabled = !isProduction && process.env.ALLOW_DEMO_RESET === 'true';
