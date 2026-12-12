import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import federation from '@originjs/vite-plugin-federation';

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
      shared: ['react', 'react-dom'],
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
