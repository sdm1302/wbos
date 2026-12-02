export const authConfigured = () => process.env.WBOS_LOCAL_ACCOUNTS!=='true' && Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
export const metaConfigured = () => Boolean(authConfigured() && process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.NEXT_PUBLIC_META_APP_ID && process.env.NEXT_PUBLIC_META_CONFIG_ID && process.env.META_APP_SECRET && process.env.TOKEN_ENCRYPTION_KEY && process.env.APP_URL?.startsWith('https://'));
export function appUrl() {
  const url = process.env.APP_URL || 'http://localhost:3000';
  if (process.env.NODE_ENV === 'production' && !url.startsWith('https://')) throw new Error('Configure an HTTPS APP_URL.');
  return new URL(url).origin;
}
