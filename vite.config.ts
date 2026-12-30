import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const PUBLIC_ENV_KEYS = [
  'VITE_SUPABASE_URL',
  'VITE_SUPABASE_ANON_KEY',
  'VITE_NETLIFY_SITE_URL',
] as const;
const CONFIG_FILE = 'trackly-public-config.js';

/** Inject only public frontend values; never serialize the process environment. */
function publicRuntimeConfig(): Plugin {
  let publicConfig: Record<string, string> = {};
  const source = () => {
    // Escape HTML-significant characters as well as JavaScript line separators.
    const serialized = JSON.stringify(publicConfig)
      .replace(/&/g, '\\u0026')
      .replace(/</g, '\\u003c')
      .replace(/>/g, '\\u003e')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');
    return `globalThis.__TRACKLY_PUBLIC_CONFIG__ = ${serialized};\n`;
  };

  return {
    name: 'trackly-public-runtime-config',
    configResolved(config) {
      const env = loadEnv(config.mode, config.root, 'VITE_');
      publicConfig = Object.fromEntries(PUBLIC_ENV_KEYS.map((key) => [key, env[key] ?? '']));
    },
    configureServer(server) {
      // The development server has no bundle-emission hook.
      server.middlewares.use((request, response, next) => {
        if (request.url?.split('?')[0] !== `/${CONFIG_FILE}`) return next();
        response.statusCode = 200;
        response.setHeader('Content-Type', 'text/javascript; charset=utf-8');
        response.setHeader('Cache-Control', 'no-store');
        response.end(source());
      });
    },
    transformIndexHtml() {
      return [
        {
          // A self-hosted classic script works with the existing Netlify CSP.
          tag: 'script',
          attrs: { id: 'trackly-public-config', src: `/${CONFIG_FILE}` },
          injectTo: 'head-prepend' as const,
        },
      ];
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: CONFIG_FILE, source: source() });
    },
  };
}

export default defineConfig({
  plugins: [react(), publicRuntimeConfig()],
  server: { port: 5173, allowedHosts: ['.e2b.app'] },
  build: { target: 'es2020', sourcemap: false },
});
