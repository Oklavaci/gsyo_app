/**
 * Local-only development mode: bypasses sign-in and routes all service
 * calls to an in-memory fixture "database" (dev/fixtures.ts) instead of
 * Supabase, so the app is fully navigable with no backend configured.
 *
 * Enable with EXPO_PUBLIC_DEV_MODE=true in .env. Never true in a
 * production build unless that env var is explicitly set at build time.
 */
export const isDevMode = process.env.EXPO_PUBLIC_DEV_MODE === 'true';
