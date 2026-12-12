import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import federation from '@originjs/vite-plugin-federation';

const SHARED_SINGLETONS = {
  react: { singleton: true, requiredVersion: '^18.3.1' },
  'react-dom': { singleton: true, requiredVersion: '^18.3.1' },
  'react-router-dom': { singleton: true, requiredVersion: '^6.28.0' },
  '@excursions/ui-kit': { singleton: true, requiredVersion: '^0.1.0' },
};

export default defineConfig({
  plugins: [
    react(),
    federation({
      name: 'web_shell',
      remotes: {
        mfe_tour_search: process.env.VITE_MFE_TOUR_SEARCH_URL ?? 'http://localhost:5174/assets/remoteEntry.js',
        mfe_live_pickup: process.env.VITE_MFE_LIVE_PICKUP_URL ?? 'http://localhost:5175/assets/remoteEntry.js',
        mfe_guide_checkin: process.env.VITE_MFE_GUIDE_CHECKIN_URL ?? 'http://localhost:5176/assets/remoteEntry.js',
      },
      shared: SHARED_SINGLETONS as any,
    }),
  ],
  build: {
    modulePreload: false,
    target: 'esnext',
    minify: false,
    cssCodeSplit: false,
  },
  server: { port: 5173 },
  preview: { port: 5173 },
});
