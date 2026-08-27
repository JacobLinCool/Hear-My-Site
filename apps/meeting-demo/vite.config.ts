import { cloudflare } from '@cloudflare/vite-plugin';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), cloudflare()],
  define: {
    __HEAR_MY_SITE_E2E__: JSON.stringify(process.env['HEAR_MY_SITE_E2E'] === '1'),
  },
});
