export type PublicRuntimeConfig = {
  VITE_SUPABASE_URL: string;
  VITE_SUPABASE_ANON_KEY: string;
  VITE_NETLIFY_SITE_URL: string;
};

type RuntimeConfig = Partial<PublicRuntimeConfig>;

/**
 * Vite loads this object from a generated self-hosted script using an explicit
 * public-key allowlist.
 * Reading it at runtime keeps an unconfigured build from being tree-shaken into
 * disabled authentication and upload handlers.
 */
export function getPublicConfig(): PublicRuntimeConfig {
  const config = (
    globalThis as typeof globalThis & {
      __TRACKLY_PUBLIC_CONFIG__?: RuntimeConfig;
    }
  ).__TRACKLY_PUBLIC_CONFIG__;
  const value = (key: keyof PublicRuntimeConfig) => config?.[key]?.trim() ?? '';
  return {
    VITE_SUPABASE_URL: value('VITE_SUPABASE_URL'),
    VITE_SUPABASE_ANON_KEY: value('VITE_SUPABASE_ANON_KEY'),
    VITE_NETLIFY_SITE_URL: value('VITE_NETLIFY_SITE_URL'),
  };
}
